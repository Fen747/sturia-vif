import type { BulkOrderLineItem, VifOrderLineItemLinkedProduct } from '../type.js'

export function getTaxes(line: BulkOrderLineItem) {
    let taxes = 0

    line.taxLines.forEach((taxLine) => {
        const taxAmount = Number(taxLine.priceSet.shopMoney.amount) * 1000

        taxes += taxAmount
    })

    return taxes
}

export function getDiscount(line: BulkOrderLineItem) {
    let discount = 0

    if (!Number.isNaN(line.totalDiscountSet.shopMoney.amount)) {
        discount += Math.round(Number(line.totalDiscountSet.shopMoney.amount) * 1000)
    }

    line.discountAllocations.forEach(({ allocatedAmountSet }) => {
        if (!Number.isNaN(allocatedAmountSet.shopMoney.amount)) {
            discount += Math.round(Number(allocatedAmountSet.shopMoney.amount) * 1000)
        }
    })

    return discount
}

export function getPrice(line: BulkOrderLineItem) {
    return Math.round(Number(line.originalTotalSet.shopMoney.amount) * 1000)
}

export function getProductPrice(line: VifOrderLineItemLinkedProduct) {
    return Math.round(Number(line.price) * 1000)
}

export function getGrossPrice(line: BulkOrderLineItem, lineNetPrice: number) {
    return line.taxLines.reduce((grossPrice, taxLine) => {
        const taxRate = 1 + Number(taxLine.rate)

        // Reduce precision because shopify applies the tax rate with 2 decimal places
        return Math.round(grossPrice / 10 / taxRate) * 10
    }, lineNetPrice)
}
