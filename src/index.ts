import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { loadConfig } from './config';
import { openDb } from './db/client';
import { resolvers, typeDefs, type GraphQLContext } from './graphql/schema';
import { createFetcher } from './utils/http';
import { createRankingService } from './services/activityRanking';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  const fetchJson = createFetcher(config);
  const rankActivities = createRankingService({ db, config, fetchJson });

  const server = new ApolloServer({ typeDefs, resolvers });
  const { url } = await startStandaloneServer(server, {
    listen: { port: config.port },
    context: async (): Promise<GraphQLContext> => ({ rankActivities }),
  });

  console.log(`Activity ranking service ready at ${url}`);
  console.log(`  db: ${config.dbPath}`);
  console.log(`  TTLs: geocoding=${config.geocodeTtlMs / 3600000}h forecast=${config.forecastTtlMs / 3600000}h marine=${config.marineTtlMs / 3600000}h`);
  console.log(`  forceRefresh=${config.forceRefresh}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
