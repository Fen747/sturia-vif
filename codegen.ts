import { CodegenConfig } from "@graphql-codegen/cli";
import { getIntrospectionQuery, buildClientSchema } from "graphql";

async function loadSchema() {
  const introspectionQuery = getIntrospectionQuery();

  const response = await fetch(
    `https://${process.env.STORE_DOMAIN}/admin/api/${
      process.env.ADMIN_VERSION ?? "2023-04"
    }/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": process.env.ADMIN_ACCES_TOKEN ?? "",
      },
      body: JSON.stringify({ query: introspectionQuery }),
    }
  );

  const data = await response.json();

  return buildClientSchema(data.data);
}

const config: CodegenConfig = {
  schema: [
    {
      "admin-api": {
        // @ts-expect-error
        loader: loadSchema,
      },
    },
  ],
  documents: ["src/**/*.ts", "src/**/*.graphql"],
  generates: {
    "src/generated/graphql.ts": {
      plugins: ["typescript", "typescript-operations"],
    },
    "src/generated/introspection.json": {
      plugins: ["introspection"],
      config: {
        minify: true,
      },
    },
  },
};

export default config;
