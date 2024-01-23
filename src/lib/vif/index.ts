import { createInterface } from 'node:readline/promises'
import { PathLike, createReadStream } from 'node:fs'
import { unlink } from 'node:fs/promises'
import { join } from 'node:path'

import Client from 'ssh2-sftp-client'
import { batchMutation, runBulkQuery } from '@iwci/shopify-tools'

import {
    InventoryAdjustQuantitiesMutation,
    InventoryAdjustQuantitiesMutationVariables,
    InventoryChangeInput,
    UpdateUnexportedOrderMutation,
    UpdateUnexportedOrderMutationVariables,
} from '../../generated/graphql.js'
import { BulkOrder, BulkOrderLineItem, VifBulkNodes } from '../type.js'
import { formatDateTime } from '../../utils/index.js'
import { stringifyCsvMatrix } from '../csv.js'
import { client } from '../client.js'

import { generateOrderVifCsvMatrix } from './csv.js'
import { GET_ORDERS } from '../graphql/queries.js'
import { DEST_PATH, ERROR_TAG, ORDER_PATH, TAG, UPDATE_PATH } from '../constants/constants.js'
import { UPDATE_ORDER, UPDATE_STOCK } from '../graphql/mutations.js'
import { createWriteStream, WriteStream } from 'fs'

export function loaderVifOrder() {
    return runBulkQuery(client, GET_ORDERS, ORDER_PATH)
}

export async function* parseOrders() {
    const rl = createInterface({
        input: createReadStream(ORDER_PATH),
        crlfDelay: Infinity,
    })

    // Keep track of all order ids to update them in batch later

    let currentOrder: BulkOrder | undefined

    function* flushCurrentOrder() {
        if (currentOrder) {
            yield currentOrder
            currentOrder = undefined
        }
    }

    for await (const line of rl) {
        const data: VifBulkNodes = JSON.parse(line)

        // If we cross an order. It mean the current `currentOrder` variable is finished building.
        // So before defining the new `currentOrder` with the current the line.
        // We process the matrix of the previous `currentOrder ` and we add it to the global csv matrix.
        if (data.__typename === 'Order') {
            yield* flushCurrentOrder()

            currentOrder = { ...data, lineItems: new Map() }
            continue
        }

        if (!currentOrder) {
            continue
        }

        // Add the line to the current order
        if (data.__typename === 'LineItem') {
            if (currentOrder.id !== data.__parentId) {
                console.warn(`Current line '${data.id}' parent does not match the current order '${currentOrder.id}'`)
                continue
            }

            if (data.variant?.additions && data.variant?.replacements) {
                console.warn(`Variant ${data.variant} has both additions and replacements`)
            }

            const lineData: BulkOrderLineItem = { ...data }

            if (data.variant?.additions) {
                lineData.additionalLines = new Map()
            }
            if (data.variant?.replacements) {
                lineData.replacementLines = new Map()
            }

            currentOrder.lineItems.set(data.id, lineData)
            continue
        }

        // Add the product variant to the current order corresponding line item
        if (data.__typename === 'ProductVariant') {
            if (!currentOrder.lineItems.has(data.__parentId)) {
                console.warn(
                    `Current order '${currentOrder.id}' does not have line '${data.__parentId}'. So product variant '${data.id}' cannot be added to line.`
                )
                continue
            }

            if (currentOrder.lineItems.has(data.__parentId)) {
                const lineItem = currentOrder.lineItems.get(data.__parentId)

                if (lineItem?.additionalLines) {
                    lineItem.additionalLines.set(data.id, data)
                }
                if (lineItem?.replacementLines) {
                    lineItem.replacementLines.set(data.id, data)
                }
            }

            continue
        }

        console.warn('Unknown line data type')
    }

    yield* flushCurrentOrder()
}

export interface OrderResult {
    inventory?: Map<string, number>
    error?: unknown
}

export type ExportResult = Map<string, OrderResult>

/**
 *
 * @returns The path of the import file
 */
export async function generateVifImportFile(
    dry: boolean
): Promise<{ orders: ExportResult; errors: Map<string, unknown>; errorCount: number; successCount: number }> {
    // Keep track of all order ids to update them in batch later
    const orders = new Map<string, OrderResult>()
    const errors = new Map<string, unknown>()
    let errorCount = 0
    let successCount = 0

    const filePath = dry
        ? join(process.cwd(), 'tmp', `${Date.now()}.csv`)
        : join(DEST_PATH, `Export des commandes du ${formatDateTime(new Date())}.csv`)
    let client: Client | null = null
    let stream: WriteStream | import('ssh2').WriteStream

    if (dry) {
        stream = createWriteStream(filePath)
    } else {
        client = new Client()

        await client.connect({
            host: process.env.FTP_HOST,
            username: process.env.FTP_USER,
            password: process.env.FTP_PASSWORD,
            port: process.env.FTP_PORT ? Number(process.env.FTP_PORT) : undefined,
        })
        await client.mkdir(DEST_PATH, true)

        stream = client.createWriteStream(filePath)
    }
    stream.on('error', console.error)

    const orderIterator = parseOrders()
    for await (const order of orderIterator) {
        try {
            const matrix = generateOrderVifCsvMatrix(order)
            const str = stringifyCsvMatrix(matrix, {
                columnSeparator: '|',
            })

            const inventory = new Map<string, number>()
            for (const [, lineItem] of order.lineItems) {
                const lines = lineItem.replacementLines ?? lineItem.additionalLines
                if (lines) {
                    for (const [, line] of lines) {
                        if (line.inventoryItem.tracked) {
                            const actualQuantity = inventory.get(line.inventoryItem.id) ?? 0
                            inventory.set(line.inventoryItem.id, actualQuantity + lineItem.quantity)
                        }
                    }
                }
            }

            await new Promise<void>((resolve, reject) =>
                stream.write(str, (err) => {
                    if (err instanceof Error) {
                        reject(err)
                    } else {
                        resolve()
                    }
                })
            )

            orders.set(order.id, { inventory: inventory.size > 0 ? inventory : undefined })
            successCount = successCount + 1
        } catch (error) {
            orders.set(order.id, { error })
            errors.set(order.id, error)
            errorCount = errorCount + 1
        }
    }

    stream.end()

    console.log({ successCount, errorCount, dry })

    console.log(filePath)

    if (successCount === 0) {
        if (dry) {
            await unlinkIfExist(filePath)
        } else {
            if (client) {
                await client.delete(filePath)
            } else {
                console.warn('Tried to delete file after export because it is empty but the client is not initialized')
            }
        }
    }

    return {
        orders,
        errors,
        successCount,
        errorCount,
    }
}

export async function updateStock(orders: ExportResult) {
    const variables: InventoryAdjustQuantitiesMutationVariables[] = []

    for (const [orderId, { inventory }] of orders) {
        const changes: InventoryChangeInput[] = []
        if (inventory) {
            for (const [inventoryItemId, delta] of inventory) {
                changes.push({
                    delta: -delta,
                    inventoryItemId,
                    locationId: process.env.DEFAULT_LOCATION_ID!,
                })
            }
        }

        if (changes.length > 0) {
            variables.push({
                input: {
                    referenceDocumentUri: orderId,
                    name: 'available',
                    reason: 'reservation_created',
                    changes,
                },
            })
        }
    }

    if (variables.length === 0) return

    return await batchMutation<InventoryAdjustQuantitiesMutation, InventoryAdjustQuantitiesMutationVariables>(
        client,
        UPDATE_STOCK,
        variables,
        {}
    )
}

export function getTagsToUpdate(orders: ExportResult) {
    const bulkVariables: UpdateUnexportedOrderMutationVariables[] = []
    for (const [id, { error }] of orders) {
        bulkVariables.push({
            id,
            tags: error ? [ERROR_TAG] : [TAG],
        })
    }

    return bulkVariables
}

export async function updateExportedOrders(bulkVariables: UpdateUnexportedOrderMutationVariables[]) {
    return await batchMutation<UpdateUnexportedOrderMutation, UpdateUnexportedOrderMutationVariables>(
        client,
        UPDATE_ORDER,
        bulkVariables,
        {}
    )
}

async function unlinkIfExist(path: PathLike) {
    try {
        await unlink(path)
    } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
            return
        }

        throw error
    }
}

export async function cleanup(path?: string) {
    const promises = [unlinkIfExist(ORDER_PATH), unlinkIfExist(UPDATE_PATH)]

    if (path) {
        promises.push(unlinkIfExist(path))
    }
    await Promise.all(promises)
}
