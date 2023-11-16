import { type HttpFunction } from '@google-cloud/functions-framework'

import { generateVifImportFile, loaderVifOrder, updateExportedOrders, cleanup } from './lib/vif/index.js'

export const vifExport: HttpFunction = async function vifExport(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).send('Method not allowed')
    }

    if (req.path !== '/') {
        return res.status(404).send()
    }

    try {
        console.log('Loading orders...')
        const { rootObjectCount } = await loaderVifOrder()

        if (!Number.isNaN(rootObjectCount) && Number(rootObjectCount) === 0) {
            console.log(`There is no orders to export. Aborting...`)

            return res.status(200).json({ success: true, count: 0 })
        }

        console.log(`Loaded ${rootObjectCount} orders. Generating CSV export...`)
        const { orders, errors } = await generateVifImportFile()
        console.log(`Exported ${rootObjectCount} orders.`)

        /*
        We could the following things to commit the inventory to an order:
            - Edit the order to update the real lines sent to vif in shopify with: https://shopify.dev/docs/apps/fulfillment/order-management-apps/order-editing
              But it will need a lot of care in order to take in account the rate limits.
            - Create a webhook to update the order lines with the additional / replacement lines when the order is created/updated.
              Then no need to handle additional lines in the CSV genration. But it will be limitted in the number of order lines an order can have.
            - Move the stock in a reserved state (the current commented solution below). The stock will not be linked to an order. So if the order changes or is aborted, the stock will not be updated back
        */
        // console.log('Updating stocks...')
        // await updateStock(orders)

        console.log('Applying tag to exported orders...')
        await updateExportedOrders(Array.from(orders.keys()))

        if (errors.length) {
            errors.forEach((error) => {
                console.error('Error on order')
                console.error(error.order)
                console.error(error.error)
            })

            throw new Error('An error occured on the previous orders')
        }

        return res.status(200).json({ success: true, count: rootObjectCount })
    } finally {
        console.log('Cleaning up files...')
        await cleanup()
        console.log('Cleaned files.')
    }
}
