import { pad } from './pad.js'

export const formatDate = function (date: Date) {
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`
}

export const formatDateTime = function (date: Date) {
    return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ${pad(date.getHours())}h${pad(
        date.getMinutes()
    )}`
}

export function parseDateWithoutTime(date: string) {
    return new Date(date.split('T')[0])
}
