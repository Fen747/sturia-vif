import gql from "graphql-tag";
import {
  BulkOperationFragment,
  BulkOperationStatus,
  GetBulkStatusQuery,
  GetBulkStatusQueryVariables,
  RunBulkQueryMutation,
  RunBulkQueryMutationVariables,
  RunBulkMutationMutation,
  RunBulkMutationMutationVariables,
  CreateStagedUploadForBulkMutation,
  CreateStagedUploadForBulkMutationVariables,
} from "../generated/graphql";
import { fetchAdminApi } from "./admin";

import { createWriteStream } from "node:fs";

import { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import { ReadableStream } from "node:stream/web";
import { Kind } from "graphql/language/kinds";
import { print } from "graphql/language/printer";
import { DocumentNode, OperationDefinitionNode } from "graphql/language/ast";

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fetchStreamToFile(url: string, filePath: string) {
  const response = await fetch(url);

  if (!response.body) throw new Error("No body");
  const body = Readable.fromWeb(
    response.body as unknown as ReadableStream<any>
  );

  const writeStream = createWriteStream(filePath);

  await finished(body.pipe(writeStream));
}

export async function waitBulkOperation(bulkOperation: BulkOperationFragment) {
  // Check status with pooling
  while (
    bulkOperation.status === BulkOperationStatus.Running ||
    bulkOperation.status === BulkOperationStatus.Created
  ) {
    sleep(5000); // Wait 5s

    const statusRes = await fetchAdminApi<
      GetBulkStatusQuery,
      GetBulkStatusQueryVariables
    >({
      query: GET_BULK_STATUS,
      variables: {
        id: bulkOperation.id,
      },
    });

    if (!statusRes.node || statusRes.node.__typename !== "BulkOperation") {
      throw new Error(
        "Failed to execute bulk operation: failed to get bulk operation status"
      );
    }

    bulkOperation = statusRes.node;
  }

  // Handle non success status
  if (bulkOperation.status !== BulkOperationStatus.Completed) {
    throw new Error(
      `Bulk operation failed with status ${bulkOperation.status} (code: ${bulkOperation.errorCode})`
    );
  }

  return bulkOperation;
}

export async function runBulkQuery(query: string, outputPath: string) {
  // Start bulk operation
  const { bulkOperationRunQuery } = await fetchAdminApi<
    RunBulkQueryMutation,
    RunBulkQueryMutationVariables
  >({
    mutation: BULK_QUERY,
    variables: {
      query: query,
    },
  });

  if (!bulkOperationRunQuery) {
    throw new Error("Failed to execute bulk operation: run query is missing");
  }

  if (bulkOperationRunQuery.userErrors.length > 0) {
    throw new Error(JSON.stringify(bulkOperationRunQuery.userErrors, null, 2));
  }

  if (!bulkOperationRunQuery.bulkOperation) {
    throw new Error(
      "Failed to execute bulk operation: bulk operation is missing"
    );
  }

  const bulkOperation = await waitBulkOperation(
    bulkOperationRunQuery.bulkOperation
  );

  if (!bulkOperation.url) {
    throw new Error("Bulk operation has no url");
  }

  await fetchStreamToFile(bulkOperation.url, outputPath);
}

export async function runBulkMutation<T = Record<string, any>>(
  mutation: string,
  variables: T[],
  outputPath: string
) {
  // Initialize bulk variables upload
  const { stagedUploadsCreate } = await fetchAdminApi<
    CreateStagedUploadForBulkMutation,
    CreateStagedUploadForBulkMutationVariables
  >({
    mutation: CREATE_STAGED_UPLOAD,
  });

  if (!stagedUploadsCreate) {
    throw new Error("Failed to create staged upload");
  }

  const variablesStr = variables.map((v) => JSON.stringify(v)).join("\r\n");

  const target = stagedUploadsCreate.stagedTargets?.[0];

  if (!target) {
    throw new Error("Failed to create staged upload: no target");
  }
  if (!target.url) {
    throw new Error("Failed to create staged upload: no target url");
  }

  const form = new FormData();
  let stagedUploadPath;
  target.parameters.forEach(({ name, value }) => {
    if (name === "key") {
      stagedUploadPath = value;
    }
    form.append(name, value);
  });
  form.append("file", new Blob([variablesStr]), "/tmp/variables.jsonl");

  if (!stagedUploadPath) {
    throw new Error("Missing stagedUploadPath");
  }

  const res = await fetch(target.url, {
    method: "POST",
    body: form,
  });

  if (!res.ok || res.status >= 400) {
    throw new Error(
      `Failed to upload bulk operation variables with status ${
        res.status
      }:\n${await res.text()}`
    );
  }

  const { bulkOperationRunMutation } = await fetchAdminApi<
    RunBulkMutationMutation,
    RunBulkMutationMutationVariables
  >({
    mutation: BULK_MUTATION,
    variables: {
      mutation,
      stagedUploadPath,
    },
  });

  if (!bulkOperationRunMutation) {
    throw new Error(
      "Failed to execute bulk operation: run mutation is missing"
    );
  }

  if (bulkOperationRunMutation.userErrors.length > 0) {
    throw new Error(
      JSON.stringify(bulkOperationRunMutation.userErrors, null, 2)
    );
  }

  if (!bulkOperationRunMutation.bulkOperation) {
    throw new Error(
      "Failed to execute bulk operation: bulk operation is missing"
    );
  }

  const bulkOperation = await waitBulkOperation(
    bulkOperationRunMutation.bulkOperation
  );

  if (!bulkOperation.url) {
    throw new Error("Bulk operation has no url");
  }

  await fetchStreamToFile(bulkOperation.url, outputPath);
}

type Mutable<T> = { -readonly [k in keyof T]: T[k] };

type DeepMutable<T> = {
  -readonly [P in keyof T]: T[P] extends ReadonlyArray<infer U>
    ? Array<DeepMutable<U>>
    : DeepMutable<T[P]>;
};

type Batched<T extends Record<string, any>> = T;

export async function batchMutation<
  T extends Record<string, any>,
  V extends Record<string, any> = Record<string, any>
>(mutationStr: string, values: V[], batchSize = 10): Promise<Batched<T>> {
  const query = gql(mutationStr) as DeepMutable<DocumentNode>;

  if (query.kind !== Kind.DOCUMENT)
    throw new Error("Query definition is missing");

  const mutationDef = query.definitions.find(
    (d) => d.kind === Kind.OPERATION_DEFINITION && d.operation === "mutation"
  ) as DeepMutable<OperationDefinitionNode>;

  if (!mutationDef) throw new Error("Failed to parse operation");

  if (mutationDef.selectionSet.selections.length > 1)
    throw new Error("You can only select one mutation at a time");
  if (mutationDef.selectionSet.selections[0]?.kind !== Kind.FIELD)
    throw new Error("The selection must be a field");

  const mutationVariables = structuredClone(mutationDef.variableDefinitions);
  const mutationSelection = structuredClone(
    mutationDef.selectionSet.selections[0]
  );

  let responses = {} as Batched<T>;

  console.log(values);
  for (var i = 0; i < values.length; i += batchSize) {
    mutationDef.name = {
      kind: Kind.NAME,
      value: `UpdateUnexportedOrder_${i / batchSize}`,
    };
    mutationDef.variableDefinitions = [];
    mutationDef.selectionSet.selections = [];

    const chunk = values.slice(i, i + batchSize);
    console.log(chunk);

    const variables: Record<string, any> = {};
    chunk.forEach((variable, j) => {
      const I = i + j;

      if (mutationVariables) {
        mutationDef.variableDefinitions?.push(
          ...structuredClone(mutationVariables).map((def, j) => {
            def.variable.name.value = `${def.variable.name.value}_${I}`;
            return def;
          })
        );
      }

      const selection = structuredClone(mutationSelection);
      selection.alias = {
        kind: Kind.NAME,
        value: `${selection.alias?.value ?? selection.name.value}_${I}`,
      };
      selection.arguments = selection.arguments?.map((arg) => {
        if (arg.value.kind === Kind.VARIABLE) {
          arg.value.name.value = `${arg.name.value}_${I}`;
        }
        return arg;
      });
      mutationDef.selectionSet.selections.push(selection);

      Object.entries(variable).forEach(([key, value]) => {
        variables[`${key}_${I}`] = value;
      });
    });

    const res = await fetchAdminApi<Record<string, any>>({
      mutation: print(query as DocumentNode),
      variables,
      headers: {
        "X-GraphQL-Cost-Include-Fields": "true",
      },
    });

    responses = {
      ...responses,
      ...res,
    };

    await sleep(1000);
  }

  return responses;
}

const BULK_OPERATION_FRAGMENT = /* GraphQL */ `
  fragment BulkOperation on BulkOperation {
    __typename
    id
    status
    errorCode
    url
  }
`;

const CREATE_STAGED_UPLOAD = /* GraphQL */ `
  mutation CreateStagedUploadForBulk {
    stagedUploadsCreate(
      input: {
        resource: BULK_MUTATION_VARIABLES
        filename: "bulk_op_vars"
        mimeType: "text/jsonl"
        httpMethod: POST
      }
    ) {
      userErrors {
        field
        message
      }
      stagedTargets {
        url
        resourceUrl
        parameters {
          name
          value
        }
      }
    }
  }
`;

const BULK_MUTATION = /* GraphQL */ `
  ${BULK_OPERATION_FRAGMENT}

  mutation RunBulkMutation($mutation: String!, $stagedUploadPath: String!) {
    bulkOperationRunMutation(
      mutation: $mutation
      stagedUploadPath: $stagedUploadPath
    ) {
      bulkOperation {
        ...BulkOperation
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const BULK_QUERY = /* GraphQL */ `
  ${BULK_OPERATION_FRAGMENT}

  mutation RunBulkQuery($query: String!) {
    bulkOperationRunQuery(query: $query) {
      bulkOperation {
        ...BulkOperation
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const GET_BULK_STATUS = /* GraphQL */ `
  ${BULK_OPERATION_FRAGMENT}

  query GetBulkStatus($id: ID!) {
    node(id: $id) {
      __typename
      ... on BulkOperation {
        ...BulkOperation
      }
    }
  }
`;
