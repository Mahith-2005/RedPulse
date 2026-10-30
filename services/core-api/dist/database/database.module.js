"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DatabaseModule = exports.DATABASE_POOL = void 0;
const common_1 = require("@nestjs/common");
const pg_1 = require("pg");
const config_1 = require("@nestjs/config");
exports.DATABASE_POOL = 'DATABASE_POOL';
async function runAutoMigrations(pool) {
    try {
        await pool.query(`
      ALTER TABLE donors ADD COLUMN IF NOT EXISTS address TEXT;
      ALTER TABLE donors ADD COLUMN IF NOT EXISTS city VARCHAR(100);
      ALTER TABLE donors ADD COLUMN IF NOT EXISTS state VARCHAR(100);
      ALTER TABLE donors ADD COLUMN IF NOT EXISTS pincode VARCHAR(20);
      ALTER TABLE donors ADD COLUMN IF NOT EXISTS location_source VARCHAR(20) DEFAULT 'MANUAL';
      ALTER TABLE donors ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMP DEFAULT NOW();

      ALTER TABLE hospitals ADD COLUMN IF NOT EXISTS city VARCHAR(100);
      ALTER TABLE hospitals ADD COLUMN IF NOT EXISTS state VARCHAR(100);
      ALTER TABLE hospitals ADD COLUMN IF NOT EXISTS pincode VARCHAR(20);
      ALTER TABLE hospitals ADD COLUMN IF NOT EXISTS blood_stock_reserved JSONB DEFAULT '{}';

      ALTER TABLE donor_responses ADD COLUMN IF NOT EXISTS reason TEXT;

      ALTER TABLE requests ADD COLUMN IF NOT EXISTS patient_name VARCHAR(255);
      ALTER TABLE requests ADD COLUMN IF NOT EXISTS patient_phone VARCHAR(20);
      ALTER TABLE requests ADD COLUMN IF NOT EXISTS hospital_name VARCHAR(255);
      ALTER TABLE requests ADD COLUMN IF NOT EXISTS hospital_address TEXT;
      ALTER TABLE requests ADD COLUMN IF NOT EXISTS city VARCHAR(100);
      ALTER TABLE requests ADD COLUMN IF NOT EXISTS state VARCHAR(100);
      ALTER TABLE requests ADD COLUMN IF NOT EXISTS pincode VARCHAR(20);
      ALTER TABLE requests ADD COLUMN IF NOT EXISTS fulfilled_stock_units INTEGER DEFAULT 0;
      ALTER TABLE requests ADD COLUMN IF NOT EXISTS remaining_donor_units INTEGER DEFAULT 0;
      ALTER TABLE requests ADD COLUMN IF NOT EXISTS fulfilled_hospitals JSONB DEFAULT '[]';

      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_approved BOOLEAN DEFAULT TRUE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS approval_status VARCHAR(30) DEFAULT 'APPROVED';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS registered_at TIMESTAMP DEFAULT NOW();
      ALTER TABLE users ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS approved_by VARCHAR(255);

      ALTER TABLE donors ADD COLUMN IF NOT EXISTS approval_status VARCHAR(30) DEFAULT 'APPROVED';

      CREATE TABLE IF NOT EXISTS stock_transactions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        hospital_id UUID REFERENCES hospitals(id) ON DELETE CASCADE,
        blood_group VARCHAR(5) NOT NULL,
        quantity INTEGER NOT NULL,
        transaction_type VARCHAR(30) NOT NULL,
        reference_id UUID,
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        created_by VARCHAR(255)
      );

      INSERT INTO users (id, email, password_hash, name, role, is_approved, approval_status)
      VALUES (
        '00000000-0000-0000-0000-000000000099',
        'admin@demo.com',
        '$2b$10$ui8WmXqdOsUVQvhkFjfb4Wh1pO2kJaW/ju7nadNOhQBk',
        'Chief Medical Administrator',
        'ADMIN',
        TRUE,
        'APPROVED'
      )
      ON CONFLICT (email) DO UPDATE 
      SET role = 'ADMIN', is_approved = TRUE, approval_status = 'APPROVED';
    `);
        console.log('✅ PostgreSQL auto-migrations verified & synchronized.');
    }
    catch (err) {
        console.warn('⚠️ Auto-migration notice:', err.message);
    }
}
let DatabaseModule = class DatabaseModule {
};
exports.DatabaseModule = DatabaseModule;
exports.DatabaseModule = DatabaseModule = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({
        providers: [
            {
                provide: exports.DATABASE_POOL,
                inject: [config_1.ConfigService],
                useFactory: (config) => {
                    const pool = new pg_1.Pool({ connectionString: config.get('DATABASE_URL') });
                    pool.on('connect', () => {
                        console.log('✅ PostgreSQL connected');
                        runAutoMigrations(pool);
                    });
                    pool.on('error', (err) => console.error('❌ PostgreSQL error', err));
                    return pool;
                },
            },
        ],
        exports: [exports.DATABASE_POOL],
    })
], DatabaseModule);
//# sourceMappingURL=database.module.js.map