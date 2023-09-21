import { pad } from './pad.js'

export const formatDate = function (date: Date) {
    return `${pad(date.getDate())}/${pad(date.getMonth())}/${date.getFullYear()}`
}

export const formatDateTime = function (date: Date) {
    return `${pad(date.getDate())}-${pad(date.getMonth())}-${date.getFullYear()} ${pad(date.getHours())}h${pad(
        date.getMinutes()
    )}`
}
