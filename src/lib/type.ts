import type { GetUnexportedOrderQuery } from '../generated/graphql'

export type VifOrder = GetUnexportedOrderQuery['orders']['edges'][number]['node']

export type VifOrderLineItem = VifOrder['lineItems']['edges'][number]['node']

export type VifOrderLineItemLinkedProduct = Exclude<
    Exclude<
        Exclude<VifOrder['lineItems']['edges'][number]['node']['variant'], null | undefined>['additions'],
        null | undefined
    >['references'],
    null | undefined
>['edges'][number]['node'] & { __typename: 'ProductVariant' }

export type VifBulkNodes =
    | VifOrder
    | (VifOrderLineItem & { __parentId: string })
    | (VifOrderLineItemLinkedProduct & { __parentId: string })

export type BulkOrder = Omit<VifOrder, 'lineItems'> & {
    lineItems: Map<string, BulkOrderLineItem>
}

export type BulkOrderLineItem = Omit<VifOrderLineItem, 'variant'> & {
    additionalLines?: Map<string, VifOrderLineItemLinkedProduct>
    replacementLines?: Map<string, VifOrderLineItemLinkedProduct>
}

export type BulkOrderLineItemAdditionalLine = VifOrderLineItemLinkedProduct

export interface VifOrderLineItemConnection {
    edges: {
        node: VifOrderLineItem
    }[]
    nodes: VifOrderLineItem[]
}
