export const GET_ORDERS = /* GraphQL */ `
    fragment TaxLine on TaxLine {
        priceSet {
            shopMoney {
                amount
            }
        }
        channelLiable
        rate
        ratePercentage
        title
    }

    fragment ProductVariants on ProductVariant {
        id
        displayName
        sku
        barcode
        price
        inventoryItem {
            id
            tracked
        }
    }

    fragment Order on Order {
        __typename
        id
        tags
        name
        createdAt
        customAttributes {
            key
            value
        }
        phone
        email
        customer {
            phone
            email
        }
        billingAddress {
            name
            address1
            address2
            zip
            city
        }
        shippingAddress {
            name
            address1
            address2
            zip
            city
        }
        shippingLine {
            taxLines {
                ...TaxLine
            }
            originalPriceSet {
                shopMoney {
                    amount
                }
            }
            code
            discountAllocations {
                allocatedAmountSet {
                    shopMoney {
                        amount
                    }
                }
            }
        }
    }

    fragment LineItem on LineItem {
        __typename
        id
        quantity
        originalTotalSet {
            shopMoney {
                amount
            }
        }
        totalDiscountSet {
            shopMoney {
                amount
            }
        }
        discountAllocations {
            allocatedAmountSet {
                shopMoney {
                    amount
                }
            }
        }
        taxLines {
            ...TaxLine
        }
        name
        sku
        variant {
            id
        }
    }

    query GetUnexportedOrder {
        orders(query: "tag_not:VIF") {
            edges {
                node {
                    __typename
                    ...Order
                    lineItems {
                        edges {
                            node {
                                __typename
                                ...LineItem
                                variant {
                                    additions: metafield(namespace: "storefront", key: "contenu_du_coffret") {
                                        namespace
                                        key
                                        references {
                                            edges {
                                                node {
                                                    __typename
                                                    ... on ProductVariant {
                                                        ...ProductVariants
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    replacements: metafield(namespace: "storefront", key: "ligne_remplacement") {
                                        namespace
                                        key
                                        references {
                                            edges {
                                                node {
                                                    __typename
                                                    ... on ProductVariant {
                                                        ...ProductVariants
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
`
