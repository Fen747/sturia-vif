export class NoOrdersToExportError extends Error {
  constructor(options?: ErrorOptions) {
    super("Their is no new orders to export", options);
  }
}
