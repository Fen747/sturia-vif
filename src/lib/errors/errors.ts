import type { BulkOrder, BulkOrderLineItem } from '../type.js'

export class NoOrdersToExportError extends Error {
    constructor(options?: ErrorOptions) {
        super('Their is no new orders to export', options)
    }
}

export class TaxError extends Error {
    name = 'TaxError'
    order: BulkOrder
    line: BulkOrderLineItem
    metadata?: any

    constructor(
        message = 'Unknown error',
        order: BulkOrder,
        line: BulkOrderLineItem,
        metadata?: any,
        options?: ErrorOptions
    ) {
        super(message, options)

        this.order = order
        this.line = line
        this.metadata = metadata
    }

    toString() {
        if (this === null || (typeof this !== 'object' && typeof this !== 'function')) {
            throw new TypeError()
        }
        let name = this.name
        name = name === undefined ? 'Error' : `${name}`
        let msg = this.message
        msg = msg === undefined ? '' : `${msg}`

        if (this.line) {
            msg += `\n\nLine: ${JSON.stringify(this.line, null, 2)}`
        }

        if (name === '') {
            return msg
        }
        if (msg === '') {
            return name
        }
        return `${name}: ${msg}`
    }
}
