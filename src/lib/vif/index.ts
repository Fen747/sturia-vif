import { batchMutation, runBulkMutation, runBulkQuery } from "../api";
import { generateOrderVifCsvMatrix } from "./csv";
import { stringifyCsvMatrix } from "../csv";
import { formatDateTime } from "../../utils";
import { BulkOrder, VifBulkNodes } from "../type";
import { createInterface } from "node:readline/promises";
import { PathLike, createReadStream, createWriteStream } from "node:fs";
import { once } from "node:events";
import { unlink } from "node:fs/promises";
import {
  UpdateUnexportedOrderMutation,
  UpdateUnexportedOrderMutationVariables,
} from "../../generated/graphql";
import { Client } from "basic-ftp";
import { basename, join } from "node:path";

const TAG = "VIF";
const ORDER_PATH = "/tmp/orders.jsonl";
const UPDATE_PATH = "/tmp/result.jsonl";

export function loaderVifOrder() {
  return runBulkQuery(GET_ORDERS, ORDER_PATH);
}

/**
 *
 * @returns The path of the import file
 */
export async function generateVifImportFile(): Promise<{
  path: string;
  orderIds: string[];
}> {
  const rl = createInterface({
    input: createReadStream(ORDER_PATH),
    crlfDelay: Infinity,
  });

  const csvPath = `/tmp/Export des commandes du ${formatDateTime(
    new Date()
  )}.csv`;
  const csv = createWriteStream(csvPath);

  // Keep track of all order ids to update them in batch later
  const orderIds: string[] = [];

  let currentOrder: BulkOrder | undefined = undefined;

  const flushCurrentOrder = () => {
    if (currentOrder) {
      const matrix = generateOrderVifCsvMatrix(currentOrder);
      const str = stringifyCsvMatrix(matrix, {
        columnSeparator: "|",
      });

      csv.write(str);

      orderIds.push(currentOrder.id);
      currentOrder = undefined;
    }
  };

  for await (const line of rl) {
    const data: VifBulkNodes = JSON.parse(line);

    // If we cross an order. It mean the current `currentOrder` variable is finished building.
    // So before defining the new `currentOrder` with the current the line.
    // We process the matrix of the previous `currentOrder ` and we add it to the global csv matrix.
    if (data.__typename === "Order") {
      flushCurrentOrder();

      currentOrder = { ...data, lineItems: new Map() };
      continue;
    }

    if (!currentOrder) {
      continue;
    }

    // Add the line to the current order
    if (data.__typename === "LineItem") {
      if (currentOrder.id !== data.__parentId) {
        console.warn(
          `Current line '${data.id}' parent does not match the current order '${currentOrder.id}'`
        );
        continue;
      }

      currentOrder.lineItems.set(data.id, {
        ...data,
        additionalLines: new Map(),
      });
      continue;
    }

    // Add the product variant to the current order corresponding line item
    if (data.__typename === "ProductVariant") {
      if (!currentOrder.lineItems.has(data.__parentId)) {
        console.warn(
          `Current order '${currentOrder.id}' does not have line '${data.__parentId}'. So product variant '${data.id}' cannot be added to line.`
        );
        continue;
      }

      currentOrder.lineItems
        .get(data.__parentId)
        ?.additionalLines.set(data.id, data);
      continue;
    }

    console.warn("Unknown line data type");
  }

  flushCurrentOrder();

  csv.end();
  await once(csv, "finish");

  return { path: csvPath, orderIds };
}

// TODO: Send to the ftp server
export async function sendVifImportFile(path: string) {
  const client = new Client();

  await client.access({
    host: process.env.FTP_HOST,
    user: process.env.FTP_USER,
    password: process.env.FTP_PASSWORD,
    port: process.env.FTP_PORT ? Number(process.env.FTP_PORT) : undefined,
    secure: true,
  });

  await client.uploadFrom(
    path,
    join(process.env.DEST_PATH ?? "/tmp", basename(path))
  );

  client.close();
}

// TODO: Add "VIF" label to all the orders
export async function updateExportedOrders(orderIds: string[]): Promise<void> {
  const bulkVariables: UpdateUnexportedOrderMutationVariables[] = orderIds.map(
    (id) => {
      return {
        id,
        tags: [TAG],
      };
    }
  );

  await batchMutation<
    UpdateUnexportedOrderMutation,
    UpdateUnexportedOrderMutationVariables
  >(UPDATE_ORDER, bulkVariables);

  // await runBulkMutation<UpdateUnexportedOrderMutationVariables>(
  //   UPDATE_ORDER,
  //   bulkVariables,
  //   UPDATE_PATH
  // );
}

async function unlinkIfExist(path: PathLike) {
  try {
    await unlink(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return;
    }

    throw error;
  }
}

export async function cleanup(path?: string) {
  const promises = [unlinkIfExist(ORDER_PATH), unlinkIfExist(UPDATE_PATH)];

  if (path) promises.push(unlinkIfExist(path));
  await Promise.all(promises);
}

export const UPDATE_ORDER = /* GraphQL */ `
  mutation UpdateUnexportedOrder($id: ID!, $tags: [String!]!) {
    test: tagsAdd(id: $id, tags: $tags) {
      userErrors {
        message
        field
      }
    }
  }
`;

export const GET_ORDERS = /* GraphQL */ `
  query GetUnexportedOrder {
    orders(query: "tag_not:${TAG}") {
      edges {
        node {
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
          lineItems {
            edges {
              node {
                __typename
                id
                variant {
                  metafield(
                    namespace: "storefront"
                    key: "contenu_du_coffret"
                  ) {
                    references {
                      edges {
                        node {
                          __typename
                          ... on ProductVariant {
                            id
                            displayName
                            sku
                            barcode
                          }
                        }
                      }
                    }
                  }
                }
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
                name
                sku
              }
            }
          }
          shippingLine {
            originalPriceSet { 
              shopMoney {
                amount
              }
            }
            discountedPriceSet { 
              shopMoney {
                amount
              }
            }
          }
        }
      }
    }
  }
`;
