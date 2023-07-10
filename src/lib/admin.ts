const AdminApiError = class extends Error {} as ErrorConstructor;
export const isAdminApiError = (error: any) => error instanceof AdminApiError;

type AdminFetchOptions = {
  headers?: HeadersInit;
};

type AdminQueryPayloadOptions<V = Record<string, any>> = AdminFetchOptions & {
  variables?: V;
};

type AdminMutationPayloadOptions<V = Record<string, any>> =
  AdminFetchOptions & {
    variables?: V;
  };

type AdminQueryOptions<V> = AdminQueryPayloadOptions<V> & {
  query: string;
  mutation?: never;
};

type AdminMutationOptions<V> = AdminMutationPayloadOptions<V> & {
  query?: never;
  mutation: string;
};

export function getAdminApiUrl() {
  if (!process.env.STORE_DOMAIN) {
    throw new Error("No api version");
  }

  return `https://${process.env.STORE_DOMAIN}/admin/api/${
    process.env.ADMIN_VERSION ?? "2023-04"
  }/graphql.json`;
}

export async function fetchAdminApi<T = unknown, V = Record<string, any>>({
  query,
  mutation,
  variables,
  headers = [],
}: AdminQueryOptions<V> | AdminMutationOptions<V>) {
  const userHeaders =
    headers instanceof Headers
      ? Object.fromEntries(headers.entries())
      : Array.isArray(headers)
      ? Object.fromEntries(headers)
      : headers;

  const queryString = query ?? mutation;

  const queryVariables = { ...variables };

  const url = getAdminApiUrl();

  if (!process.env.ADMIN_ACCES_TOKEN) {
    throw new Error("No access token");
  }

  const requestInit: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": process.env.ADMIN_ACCES_TOKEN,
      ...userHeaders,
    },
    body: JSON.stringify({
      query: queryString,
      variables: queryVariables,
    }),
  };

  const response = await fetch(url, requestInit);
  const body = await response.text();

  if (!response.ok) {
    /**
     * The Admin API might return a string error, or a JSON-formatted {error: string}.
     * We try both and conform them to a single {errors} format.
     */
    let errors;
    try {
      errors = parseJSON(body);
    } catch (_e) {
      errors = [{ message: body }];
    }

    throwError(response, errors);
  }

  const { data, errors } = parseJSON(body);

  if (errors?.length) throwError(response, errors, AdminApiError);

  return data as T;
}

function throwError<T>(
  response: Response,
  // @ts-expect-error
  errors: AdminApiResponse<T>["errors"],
  ErrorConstructor = Error
) {
  const reqId = response.headers.get("x-request-id");
  const reqIdMessage = reqId ? ` - Request ID: ${reqId}` : "";

  if (errors) {
    const errorMessages =
      typeof errors === "string"
        ? errors
        : // @ts-expect-error
          errors.map((error) => error.message).join("\n");

    throw new ErrorConstructor(errorMessages + reqIdMessage);
  }

  throw new ErrorConstructor(
    `API response error: ${response.status}` + reqIdMessage
  );
}

export function parseJSON(json: any) {
  if (String(json).includes("__proto__")) return JSON.parse(json, noproto);
  return JSON.parse(json);
}
function noproto(k: string, v: string) {
  if (k !== "__proto__") return v;
}
