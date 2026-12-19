import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: 'schema/schema.graphql',
  generates: {
    'src/generated/graphql.ts': {
      plugins: ['typescript', 'typescript-resolvers'],
      config: {
        enumsAsConst: true,
        namingConvention: { enumValues: 'keep' },
        useTypeImports: true,
        strictScalars: true,
        // Every scalar travels as a string. Formats are described in the schema.
        scalars: { DateTime: 'string', LocalDate: 'string', LocalTime: 'string' },
      },
    },
  },
};

export default config;
