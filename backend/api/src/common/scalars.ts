import { GraphQLError, GraphQLScalarType, Kind } from 'graphql';

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

function stringScalar(name: string, parse: (value: string) => string = (value) => value) {
  const parseValue = (value: unknown) => {
    if (typeof value !== 'string') throw new GraphQLError(`${name} must be a string.`);
    return parse(value);
  };
  return new GraphQLScalarType({
    name,
    serialize: (value) => value,
    parseValue,
    parseLiteral: (node) => parseValue(node.kind === Kind.STRING ? node.value : undefined),
  });
}

/**
 * Instants come from the API's own slots, so a bad one is a client bug and is rejected here.
 * Dates and times are typed by people, so services check them and report the field.
 */
export const scalars = {
  DateTime: stringScalar('DateTime', (value) => {
    const instant = new Date(value);
    if (!INSTANT.test(value) || Number.isNaN(instant.getTime())) {
      throw new GraphQLError('DateTime must be ISO 8601 with a UTC offset.');
    }
    return instant.toISOString();
  }),
  LocalDate: stringScalar('LocalDate'),
  LocalTime: stringScalar('LocalTime'),
};
