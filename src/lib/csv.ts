export type RowValueGetter<ColumnData = unknown> =
    | undefined
    | null
    | string
    | ((row: ColumnData, rowIndex: number, columnIndex: number) => string | undefined | null)

export interface ColumnConfiguration<ColumnData = unknown> {
    title: string
    description?: string
    value?: RowValueGetter<ColumnData>
}

export interface CsvOptions<ColumnData = unknown> extends CsvMatrixOptions, MatrixOptions<ColumnData> {
    showHeader?: boolean
}

export function generateCsv<ColumnData = unknown>(options: CsvOptions<ColumnData>) {
    const { columns, showHeader = true } = options

    const matrix = generateMatrix(options)

    if (showHeader) {
        const header = columns.map((c) => c.title)

        matrix.unshift(header)
    }

    return stringifyCsvMatrix(matrix, options)
}

export interface MatrixOptions<ColumnData = unknown> {
    columns: ColumnConfiguration<ColumnData>[]
    rows: ColumnData[]
}

export function generateMatrix<ColumnData = unknown>(options: MatrixOptions<ColumnData>) {
    const { columns, rows } = options

    return rows.map((row, i) => generateRow(columns, row, i))
}

export function generateRow<ColumnData = unknown>(
    columns: ColumnConfiguration<ColumnData>[],
    row: ColumnData,
    index = 0
) {
    return columns.map((column, colIndex) => {
        let value: string
        if (!column.value) {
            value = ''
        } else if (typeof column.value === 'function') {
            value = column.value(row, index, colIndex) ?? ''
        } else {
            value = column.value ?? ''
        }

        return String(value)
            .normalize('NFD')
            .replace(/\p{Diacritic}/gu, '')
    })
}

export interface CsvMatrixOptions {
    /**
     * @default ;
     */
    columnSeparator?: string

    /**
     * @default \r\n
     */
    lineSeparator?: string

    /**
     * @default true
     */
    fileEndNewLine?: boolean
}

export function stringifyCsvMatrix(matrix: string[][], options: CsvMatrixOptions = {}) {
    const { columnSeparator = ';', lineSeparator = '\r\n', fileEndNewLine = true } = options

    if (fileEndNewLine) {
        matrix.push([])
    }

    const joinColumns = (row: string[]) => row.join(columnSeparator)

    return matrix.map(joinColumns).join(lineSeparator)
}
