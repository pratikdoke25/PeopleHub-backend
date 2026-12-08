import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppDataSource } from './data-source';

/**
 * Makes the application's TypeORM `DataSource` injectable (`constructor(dataSource: DataSource)`)
 * and closes its connections when the application shuts down.
 *
 * It reuses `AppDataSource`, the single instance the TypeORM CLI, the migration script and the
 * tests also use. Building the application doesn't connect to the database: `main.ts` connects
 * before it starts listening (see `connectDatabase`), and the tests connect their own database.
 */
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => ({ ...AppDataSource.options, manualInitialization: true }),
      dataSourceFactory: async () => AppDataSource,
    }),
  ],
})
export class DatabaseModule {}
