import { GraphQLError, GraphQLScalarType } from 'graphql';
import type { PlaceActivityRanking } from '../services/activityRanking';

/**
 * Lean, single-purpose API:
 *   query { rankActivities(place: "Cape Town") { ... } }
 *
 * Deliberate omissions (documented in docs/implementation-plan.md):
 *  - no disambiguation args (countryCode/admin1) — hard-coded heuristic instead,
 *    with alternativeLocations always returned so callers can retry.
 *  - no forceRefresh arg — that's an internal debug flag, not a public knob.
 */

const GraphQLJSON = new GraphQLScalarType({
  name: 'JSON',
  description: 'Arbitrary JSON value (used for transparent per-activity metrics).',
  serialize: (v) => v,
  parseValue: (v) => v,
  parseLiteral: () => {
    throw new GraphQLError('JSON literal input is not supported.');
  },
});

export const typeDefs = /* GraphQL */ `
  scalar JSON

  type Query {
    "Rank how good the next 7 days are for each activity at a place."
    rankActivities(place: String!): PlaceActivityRanking!
  }

  type PlaceActivityRanking {
    "The search string as provided."
    query: String!
    "The town this forecast is actually for."
    resolvedLocation: Location!
    "Other matches from geocoding, so the caller can retry with a more specific name."
    alternativeLocations: [Location!]!
    forecastWindow: ForecastWindow!
    "7 days, chronological. Sort or pick maxima client-side."
    days: [DayRanking!]!
    "Assumptions and limitations that apply to these scores."
    notes: [String!]!
  }

  type Location {
    id: Int
    name: String!
    country: String
    countryCode: String
    latitude: Float!
    longitude: Float!
    timezone: String
    elevation: Float
    featureCode: String
    population: Int
  }

  type ForecastWindow {
    startDate: String!
    endDate: String!
    timezone: String!
    days: Int!
  }

  type DayRanking {
    date: String!
    activities: [ActivityScore!]!
  }

  type ActivityScore {
    activity: Activity!
    "0-100, null when the activity is not applicable here."
    score: Int
    rating: String!
    applicable: Boolean!
    "Short human-readable explanation of the main drivers."
    reason: String
    "Raw daily inputs used for this score, for auditability."
    metrics: JSON
  }

  enum Activity {
    SKIING
    SURFING
    OUTDOOR_SIGHTSEEING
    INDOOR_SIGHTSEEING
  }
`;

export interface GraphQLContext {
  rankActivities: (place: string) => Promise<PlaceActivityRanking>;
}

export const resolvers = {
  JSON: GraphQLJSON,
  Query: {
    rankActivities: (
      _parent: unknown,
      args: { place: string },
      context: GraphQLContext,
    ) => context.rankActivities(args.place),
  },
};
