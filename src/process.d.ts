declare global {
    namespace NodeJS {
        interface ProcessEnv {
            STORE_DOMAIN?: string
            ADMIN_ACCES_TOKEN?: string
            ADMIN_VERSION?: string
            FTP_HOST?: string
            FTP_USER?: string
            FTP_PASSWORD?: string
            FTP_PORT?: string
            DEST_PATH?: string
            DEFAULT_LOCATION_ID?: string
        }
    }
}

export {}
