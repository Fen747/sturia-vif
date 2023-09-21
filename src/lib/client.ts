import { AdminApiClient } from '@iwci/shopify-tools'

if (!process.env.ADMIN_ACCES_TOKEN) {
    throw new Error('ADMIN_ACCES_TOKEN must be set')
}
if (!process.env.ADMIN_VERSION) {
    throw new Error('ADMIN_VERSION must be set')
}
if (!process.env.STORE_DOMAIN) {
    throw new Error('STORE_DOMAIN must be set')
}

export const client = new AdminApiClient({
    adminApiSecret: process.env.ADMIN_ACCES_TOKEN,
    adminApiVersion: process.env.ADMIN_VERSION,
    storeDomain: `https://${process.env.STORE_DOMAIN}`,
})
