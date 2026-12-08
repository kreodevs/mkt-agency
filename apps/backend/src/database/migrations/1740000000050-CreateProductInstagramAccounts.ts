import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProductInstagramAccounts1740000000050 implements MigrationInterface {
  name = 'CreateProductInstagramAccounts1740000000050';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS product_instagram_accounts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        app_id VARCHAR(128),
        app_secret_enc TEXT,
        ig_user_id VARCHAR(128),
        username VARCHAR(128),
        name VARCHAR(255),
        account_type VARCHAR(64),
        profile_picture_url TEXT,
        access_token_enc TEXT,
        token_expires_at TIMESTAMPTZ,
        scopes TEXT,
        connection_mode VARCHAR(32) NOT NULL DEFAULT 'oauth',
        status VARCHAR(32) NOT NULL DEFAULT 'disconnected',
        last_error TEXT,
        connected_at TIMESTAMPTZ,
        last_published_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_product_instagram_accounts_tenant_product UNIQUE (tenant_id, product_id)
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_product_instagram_accounts_tenant_status
      ON product_instagram_accounts (tenant_id, status)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS product_instagram_accounts`);
  }
}
