export const UPDATE_ORDER = /* GraphQL */ `
    mutation UpdateUnexportedOrder($id: ID!, $tags: [String!]!) {
        tagsAdd(id: $id, tags: $tags) {
            userErrors {
                message
                field
            }
        }
    }
`

export const UPDATE_STOCK = /* GraphQL */ `
    mutation inventoryAdjustQuantities($input: InventoryAdjustQuantitiesInput!) {
        inventoryAdjustQuantities(input: $input) {
            userErrors {
                field
                message
            }
        }
    }
`
