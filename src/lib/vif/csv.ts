import { generateMatrix, generateRow } from '../csv.js'
import { BulkOrder } from '../type.js'
import { formatDate, parseDateWithoutTime } from '../../utils/index.js'

export function getDeliveryDate(attributes: BulkOrder['customAttributes']): Date | null {
    const deliveryDateAttribute = attributes?.find((attribute) => attribute.key === 'deliveryDate')

    if (!deliveryDateAttribute || !deliveryDateAttribute.value || typeof deliveryDateAttribute.value !== 'string') {
        return null
    }

    return parseDateWithoutTime(deliveryDateAttribute.value)
}

interface LineRow {
    sku?: string
    quantity: number
    netPrice: number
    comment?: string
}

export function generateOrderVifCsvMatrix(order: BulkOrder): string[][] {
    const matrix: string[][] = []

    matrix.push(
        generateRow(
            [
                {
                    title: 'IDENTIFIANT',
                    description: "L'identification du type de ligne E pour entête",
                    value: 'E',
                },
                {
                    title: 'CODE SOCIETE',
                    description: 'Le code société : toujours indiquer ST en majuscule',
                    value: 'ST',
                },
                {
                    title: 'CODE ETABLISSEMENT',
                    description: 'Le code établissement : toujours indiquer 01 en format texte',
                    value: '01',
                },
                {
                    title: 'CLIENT',
                    description:
                        'Le code du client : 1 seul et unique code client : W210701001 pour toutes les commandes',
                    value: 'W210701001',
                },
                {
                    title: 'REF CMDE CLIENT',
                    description: 'Le numéro de la commande client',
                    value: (row) => row.name.substring(1),
                },
                {
                    title: 'DATE COMMANDE',
                    description: 'La date de commande au format JJ/MM/AAAA',
                    value: (row) => formatDate(new Date(row.createdAt)),
                },
                {
                    title: 'DATE LIVRAISON',
                    description: 'La date de livraison au format JJ/MM/AAAA',
                    value: () => {
                        const deliveryDate = getDeliveryDate(order.customAttributes)

                        return deliveryDate ? formatDate(deliveryDate) : ''
                    },
                },
                {
                    title: 'TEL;MAIL CONTACT LIVRE',
                    description: "Le téléphone du contact livré (15 positions maximum) l'email de contact",
                    value: (row) =>
                        `${row.shippingAddress?.phone?.replace('+33', '0').trim() ?? ''};${row.email?.trim() ?? ''}`,
                },
                {
                    title: 'FAC - RAISON SOCIALE',
                    description: 'La raison sociale du facturé',
                    value: (row) => row.billingAddress?.name ?? '',
                },
                {
                    title: 'FAC - ADRESSE 1',
                    description: "L'adresse 1 du facturé",
                    value: (row) => row.billingAddress?.address1?.toUpperCase() ?? '',
                },
                {
                    title: 'FAC - ADRESSE 2',
                    description: "L'adresse 2 du facturé",
                    value: (row) => row.billingAddress?.address2?.toUpperCase() ?? '',
                },
                {
                    title: 'FAC - CODE POSTAL',
                    description: 'Le code postal du facturé',
                    value: (row) => row.billingAddress?.zip ?? '',
                },
                {
                    title: 'FAC - VILLE',
                    description: 'La ville du facturé',
                    value: (row) => row.billingAddress?.city?.toUpperCase() ?? '',
                },
                {
                    title: 'LIV - RAISON SOCIALE',
                    description: 'La raison sociale du livré = contact du livré à / Prénom+ Nom',
                    value: (row) => row.shippingAddress?.name ?? '',
                },
                {
                    title: 'LIV - ADRESSE 1',
                    description: "L'adresse 1 du livré",
                    value: (row) => row.shippingAddress?.address1?.toUpperCase() ?? '',
                },
                {
                    title: 'LIV - ADRESSE 2',
                    description: "L'adresse 2 du livré",
                    value: (row) => row.shippingAddress?.address2?.toUpperCase() ?? '',
                },
                {
                    title: 'LIV - CODE POSTAL',
                    description: 'Le code postal du livré',
                    value: (row) => row.shippingAddress?.zip ?? '',
                },
                {
                    title: 'LIV - VILLE',
                    description: 'La ville du livré',
                    value: (row) => row.shippingAddress?.city?.toUpperCase() ?? '',
                },
            ],
            order
        )
    )

    const lineRows = Array.from(order.lineItems.values()).reduce<LineRow[]>((acc, line) => {
        let netDiscount = 0
        const quantity = Number(line.quantity)

        if (!Number.isNaN(line.totalDiscountSet.shopMoney.amount)) {
            netDiscount += Math.round(Number(line.totalDiscountSet.shopMoney.amount) * 1000)
        }

        line.discountAllocations.forEach(({ allocatedAmountSet }) => {
            if (!Number.isNaN(allocatedAmountSet.shopMoney.amount)) {
                netDiscount += Math.round(Number(allocatedAmountSet.shopMoney.amount) * 1000)
            }
        })

        let netPrice = Math.round(Number(line.originalTotalSet.shopMoney.amount) * 1000)

        line.taxLines.forEach((taxLine) => {
            const taxAmount = Number(taxLine.priceSet.shopMoney.amount) * 1000

            netPrice -= taxAmount
        })

        if (line.replacementLines && line.replacementLines.size > 0) {
            let linePriceSum = 0
            Array.from(line.replacementLines.values()).forEach((replacementLine) => {
                let lineNetPrice = Math.round(Number(replacementLine.price) * 1000)

                // If a discount is still available. Remove all you can from the current price.
                let appliedDiscount = 0
                if (netDiscount > 0) {
                    if (netDiscount > lineNetPrice) {
                        appliedDiscount = lineNetPrice
                    } else {
                        appliedDiscount = netDiscount
                    }
                }
                lineNetPrice -= appliedDiscount
                netDiscount -= appliedDiscount

                line.taxLines.forEach((taxLine) => {
                    const taxRate = 1 + Number(taxLine.rate)

                    // Reduce precision because shopify applies the tax rate with 2 decimal places
                    lineNetPrice = Math.round(lineNetPrice / 10 / taxRate) * 10
                })

                linePriceSum += lineNetPrice

                acc.push({
                    netPrice: lineNetPrice / quantity,
                    quantity,
                    comment:
                        replacementLine.displayName + (appliedDiscount > 0 ? ` (${appliedDiscount} discount)` : ''),
                    sku: replacementLine.sku ?? '',
                })
            })

            if (netPrice !== linePriceSum) {
                throw new Error(
                    `Critical fiscal error: Line ${line.id} has a line price that does not match the sum of the replacement lines`
                )
            }
        } else {
            acc.push({
                netPrice: (netPrice - netDiscount) / quantity,
                quantity,
                sku: line.sku ?? '',
                comment: line.name + (netDiscount > 0 ? ` (${netDiscount} discount)` : ''),
            })

            if (line.additionalLines && line.additionalLines.size > 0) {
                Array.from(line.additionalLines.values()).forEach((additionalLine) => {
                    acc.push({
                        netPrice: 0,
                        quantity: line.quantity,
                        comment: additionalLine.displayName,
                        sku: additionalLine.sku ?? '',
                    })
                })
            }
        }

        return acc
    }, [])

    if (order.shippingLine) {
        let fees = Math.round(Number(order.shippingLine.originalPriceSet.shopMoney.amount) * 1000)

        order.shippingLine.discountAllocations.forEach((allocation) => {
            fees -= Math.round(Number(allocation.allocatedAmountSet.shopMoney.amount) * 1000)
        })

        order.shippingLine.taxLines.forEach((taxLine) => {
            const taxAmount = Number(taxLine.priceSet.shopMoney.amount) * 1000

            fees -= taxAmount
        })

        if (fees > 0) {
            lineRows.push({
                netPrice: fees,
                quantity: 1,
                comment: '',
                sku: 'FDPSTURIA',
            })
        }
    }

    matrix.push(
        ...generateMatrix({
            columns: [
                {
                    title: 'IDENTIFIANT',
                    description: "L'identification du type de ligne L pour ligne",
                    value: 'L',
                },
                {
                    title: 'CODE SOCIETE',
                    description: 'Le code société : toujours indiquer ST en majuscule',
                    value: 'ST',
                },
                {
                    title: 'CODE ETABLISSEMENT',
                    description: 'Le code établissement : toujours indiquer 01 en format texte',
                    value: '01',
                },
                {
                    title: 'REF CMDE CLIENT',
                    description: 'Numéro de la commande client',
                    value: order.name.substring(1),
                },
                {
                    title: 'NUM LIGNE',
                    description: 'Numéro des lignes - numérotées de 1 à X à chaque nouvelle commande',
                    value: (_row, index) => (index + 1).toString(),
                },
                {
                    title: 'CODE ARTICLE',
                    description: 'Code article',
                    value: (row) => row.sku,
                },
                {
                    title: 'QTE COMMANDEE',
                    description: 'Quantités commandées multipliées par 1000',
                    value: (row) => (row.quantity * 1000).toFixed(0),
                },
                {
                    title: 'PRIX SAISI',
                    description: 'Prix saisi - toujours indiquer la lettre O en majuscule',
                    value: 'O',
                },
                {
                    title: 'PRIX NET',
                    description: 'Le prix net HT multiplié par 1000',
                    value: (row) => row.netPrice.toFixed(0),
                },
                {
                    title: 'COMMENTAIRE ARTICLE/KIT',
                    description:
                        'Le commentaire lié aux articles KITS/COFFRETS (détail du numéro de coffret et des articles contenus)',
                    value: (row) => row.comment,
                },
                {
                    title: 'TEMOIN GRATUIT',
                    description:
                        'Témoin de Gratuité. Lettre O pour Oui gratuit. Lettre N pour Non payant (Obligatoire)',
                    value: (row) => (row.netPrice === 0 ? 'O|' : 'N|'),
                },
            ],
            rows: lineRows,
        })
    )

    return matrix
}
