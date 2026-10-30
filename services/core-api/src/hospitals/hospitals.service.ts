import { Injectable, Inject } from '@nestjs/common';
import { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import { NotificationsService } from '../notifications/notifications.service';
import { getCompatibleDonorGroups } from '../matching/scoring.engine';

@Injectable()
export class HospitalsService {
  constructor(
    @Inject(DATABASE_POOL) private db: Pool,
    private notificationsService: NotificationsService,
  ) {}

  async findAll() {
    const res = await this.db.query('SELECT * FROM hospitals ORDER BY name');
    return res.rows;
  }

  async findById(id: string) {
    const res = await this.db.query('SELECT * FROM hospitals WHERE id=$1', [id]);
    return res.rows[0];
  }

  async findByUserId(userId: string) {
    const res = await this.db.query('SELECT * FROM hospitals WHERE user_id=$1', [userId]);
    return res.rows[0];
  }

  async getDashboardData(hospitalId: string) {
    const [hospital, activeRequests, recentResponses] = await Promise.all([
      this.db.query('SELECT * FROM hospitals WHERE id=$1', [hospitalId]),
      this.db.query(
        `SELECT r.*, u.name as donor_name, d.blood_group as donor_blood_group,
                ts.donor_lat, ts.donor_lng, ts.eta_seconds, ts.distance_remaining_km
         FROM requests r
         LEFT JOIN donors d ON r.matched_donor_id = d.id
         LEFT JOIN users u ON d.user_id = u.id
         LEFT JOIN tracking_sessions ts ON ts.request_id = r.id AND ts.completed_at IS NULL
         WHERE r.hospital_id = $1 AND r.status NOT IN ('FULFILLED','CANCELLED')
         ORDER BY r.created_at DESC`,
        [hospitalId],
      ),
      this.db.query(
        `SELECT dr.*, u.name, d.blood_group, d.ai_score, d.lat, d.lng,
                r.urgency, r.blood_group as requested_blood_group
         FROM donor_responses dr
         JOIN donors d ON dr.donor_id = d.id
         JOIN users u ON d.user_id = u.id
         JOIN requests r ON dr.request_id = r.id
         WHERE r.hospital_id = $1
         ORDER BY dr.notified_at DESC LIMIT 20`,
        [hospitalId],
      ),
    ]);

    return {
      hospital: hospital.rows[0],
      activeRequests: activeRequests.rows,
      recentResponses: recentResponses.rows,
    };
  }

  async updateBloodStock(hospitalId: string, stock: Record<string, number>) {
    await this.db.query(
      'UPDATE hospitals SET blood_stock=$1 WHERE id=$2',
      [JSON.stringify(stock), hospitalId],
    );
    this.notificationsService.broadcastBloodStock(hospitalId, stock);

    // Reactive Fulfillment Trigger: Check for pending requests that can be fulfilled now
    const pendingRequests = await this.db.query(
        `SELECT id, blood_group, units_needed FROM requests 
         WHERE hospital_id=$1 AND status='MATCHING' AND blood_group = ANY($2::text[])
         ORDER BY created_at ASC`,
        [hospitalId, Object.keys(stock)]
    );

    let updatedStock = { ...stock };
    let stockChanged = false;

    for (const req of pendingRequests.rows) {
        const unitsNeeded = req.units_needed || 1;
        if ((updatedStock[req.blood_group] || 0) >= unitsNeeded) {
            // Fullfill this one
            updatedStock[req.blood_group] -= unitsNeeded;
            stockChanged = true;
            
            await this.db.query(
                `UPDATE requests SET status='FULFILLED', fulfilled_at=NOW(), 
                        notes=COALESCE(notes, '') || '\n(Auto-fulfilled from manual stock replenishment)'
                 WHERE id=$1`,
                [req.id]
            );
            this.notificationsService.broadcastRequestUpdate(req.id, 'FULFILLED', null);
        }
    }

    if (stockChanged) {
        await this.db.query('UPDATE hospitals SET blood_stock=$1 WHERE id=$2', [JSON.stringify(updatedStock), hospitalId]);
        this.notificationsService.broadcastBloodStock(hospitalId, updatedStock);
        return { success: true, stock: updatedStock, autoFulfilled: true };
    }

    return { success: true, stock };
  }

  async searchStockAcrossHospitals(dto: {
    bloodGroup: string;
    unitsNeeded?: number;
    lat: number;
    lng: number;
    excludeHospitalId?: string;
  }) {
    const compatibleGroups = getCompatibleDonorGroups(dto.bloodGroup);
    const units = dto.unitsNeeded || 1;

    // Use PostGIS distance to all hospitals
    let query = `
      SELECT h.id, h.name, h.address, h.city, h.state, h.pincode, h.lat, h.lng,
             h.blood_stock, h.contact_phone,
             ST_Distance(h.location, ST_MakePoint($2, $1)::geography) / 1000 AS distance_km
      FROM hospitals h
      WHERE h.location IS NOT NULL
    `;
    const params: any[] = [dto.lat, dto.lng];

    if (dto.excludeHospitalId) {
      params.push(dto.excludeHospitalId);
      query += ` AND h.id != $${params.length}`;
    }

    query += ` ORDER BY distance_km ASC`;
    const res = await this.db.query(query, params);

    const results: any[] = [];

    for (const h of res.rows) {
      let stock = h.blood_stock;
      if (typeof stock === 'string') {
        try { stock = JSON.parse(stock); } catch (e) { stock = {}; }
      }
      stock = stock || {};

      // Check exact blood group stock
      const exactUnits = stock[dto.bloodGroup] || 0;
      
      // Check total compatible stock
      let totalCompatibleUnits = 0;
      const compatibleBreakdown: Record<string, number> = {};
      for (const group of compatibleGroups) {
        const count = stock[group] || 0;
        if (count > 0) {
          compatibleBreakdown[group] = count;
          totalCompatibleUnits += count;
        }
      }

      if (totalCompatibleUnits > 0) {
        results.push({
          hospitalId: h.id,
          hospitalName: h.name,
          address: h.address,
          city: h.city,
          contactPhone: h.contact_phone,
          lat: h.lat,
          lng: h.lng,
          distanceKm: parseFloat(h.distance_km ? parseFloat(h.distance_km).toFixed(1) : '0'),
          exactUnits,
          totalCompatibleUnits,
          compatibleBreakdown,
          hasExactMatch: exactUnits >= units,
          hasCompatibleMatch: totalCompatibleUnits >= units,
        });
      }
    }

    // Sort by hasExactMatch DESC, hasCompatibleMatch DESC, distanceKm ASC
    results.sort((a, b) => {
      if (a.hasExactMatch !== b.hasExactMatch) return a.hasExactMatch ? -1 : 1;
      if (a.hasCompatibleMatch !== b.hasCompatibleMatch) return a.hasCompatibleMatch ? -1 : 1;
      return a.distanceKm - b.distanceKm;
    });

    return results;
  }

  async recordStockTransaction(
    hospitalId: string,
    bloodGroup: string,
    quantity: number,
    type: string,
    notes?: string,
    referenceId?: string,
    createdBy?: string
  ) {
    const res = await this.db.query(
      `INSERT INTO stock_transactions (hospital_id, blood_group, quantity, transaction_type, reference_id, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [hospitalId, bloodGroup, quantity, type, referenceId || null, notes || null, createdBy || 'ADMIN']
    );
    return res.rows[0];
  }

  async createHospital(dto: {
    name: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    lat: number;
    lng: number;
    contactPhone?: string;
    bloodStock?: Record<string, number>;
  }) {
    const defaultStock = dto.bloodStock || {
      'A+': 0, 'A-': 0, 'B+': 0, 'B-': 0,
      'AB+': 0, 'AB-': 0, 'O+': 0, 'O-': 0
    };

    const userRes = await this.db.query(
      `INSERT INTO users (email, password_hash, name, phone, role)
       VALUES ($1, $2, $3, $4, 'HOSPITAL')
       RETURNING id`,
      [
        `hosp_${Date.now()}@redpulse.local`,
        '$2b$10$ui8WmXqdOsUVQvhkFjfb4Wh1pO2kJaW/ju7nadNOhQBk', // demo123
        dto.name,
        dto.contactPhone || null
      ]
    );
    const userId = userRes.rows[0].id;

    const hospRes = await this.db.query(
      `INSERT INTO hospitals (user_id, name, address, city, state, pincode, lat, lng, location, contact_phone, blood_stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ST_MakePoint($8, $7)::geography, $9, $10)
       RETURNING *`,
      [
        userId,
        dto.name,
        dto.address || null,
        dto.city || null,
        dto.state || null,
        dto.pincode || null,
        dto.lat,
        dto.lng,
        dto.contactPhone || null,
        JSON.stringify(defaultStock)
      ]
    );

    return hospRes.rows[0];
  }

  async updateHospital(id: string, dto: {
    name?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    lat?: number;
    lng?: number;
    contactPhone?: string;
    bloodStock?: Record<string, number>;
  }) {
    const hosp = await this.findById(id);
    if (!hosp) throw new Error('Hospital not found');

    const updates: string[] = [];
    const params: any[] = [];

    if (dto.name !== undefined) {
      params.push(dto.name);
      updates.push(`name=$${params.length}`);
    }
    if (dto.address !== undefined) {
      params.push(dto.address);
      updates.push(`address=$${params.length}`);
    }
    if (dto.city !== undefined) {
      params.push(dto.city);
      updates.push(`city=$${params.length}`);
    }
    if (dto.state !== undefined) {
      params.push(dto.state);
      updates.push(`state=$${params.length}`);
    }
    if (dto.pincode !== undefined) {
      params.push(dto.pincode);
      updates.push(`pincode=$${params.length}`);
    }
    if (dto.contactPhone !== undefined) {
      params.push(dto.contactPhone);
      updates.push(`contact_phone=$${params.length}`);
    }
    if (dto.bloodStock !== undefined) {
      params.push(JSON.stringify(dto.bloodStock));
      updates.push(`blood_stock=$${params.length}`);
    }
    if (dto.lat !== undefined && dto.lng !== undefined) {
      params.push(dto.lat);
      updates.push(`lat=$${params.length}`);
      params.push(dto.lng);
      updates.push(`lng=$${params.length}`);
      updates.push(`location=ST_MakePoint(${dto.lng}, ${dto.lat})::geography`);
    }

    if (updates.length > 0) {
      params.push(id);
      await this.db.query(
        `UPDATE hospitals SET ${updates.join(', ')}, updated_at=NOW() WHERE id=$${params.length}`,
        params
      );
    }

    return this.findById(id);
  }

  async deleteHospital(id: string) {
    const hosp = await this.findById(id);
    if (!hosp) return { success: false };
    await this.db.query('DELETE FROM hospitals WHERE id=$1', [id]);
    if (hosp.user_id) {
      await this.db.query('DELETE FROM users WHERE id=$1', [hosp.user_id]);
    }
    return { success: true, id };
  }

  async restockHospital(hospitalId: string, dto: {
    bloodGroup: string;
    units?: number;
    deltaUnits?: number;
    type?: string;
    notes?: string;
    createdBy?: string;
  }) {
    const hosp = await this.findById(hospitalId);
    if (!hosp) throw new Error('Hospital not found');

    const delta = Number(dto.units ?? dto.deltaUnits ?? 0);
    if (isNaN(delta)) throw new Error('Invalid units parameter');

    let rawStock = hosp.blood_stock;
    if (typeof rawStock === 'string') {
      try { rawStock = JSON.parse(rawStock); } catch (e) { rawStock = {}; }
    }
    rawStock = rawStock || {};

    const groups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
    const stock: Record<string, number> = {};
    for (const g of groups) {
      stock[g] = Number(rawStock[g]) || 0;
    }

    const currentUnits = stock[dto.bloodGroup] || 0;
    const nextUnits = Math.max(0, currentUnits + delta);
    stock[dto.bloodGroup] = nextUnits;

    await this.updateBloodStock(hospitalId, stock);
    try {
      await this.recordStockTransaction(
        hospitalId,
        dto.bloodGroup,
        delta,
        dto.type || (delta >= 0 ? 'DONATION_RECEIVED' : 'ADJUSTMENT'),
        dto.notes,
        undefined,
        dto.createdBy
      );
    } catch (txErr) {
      console.warn('[HOSPITAL] Notice: Stock transaction log:', txErr.message);
    }

    return { success: true, stock, currentStock: stock, bloodGroup: dto.bloodGroup, currentUnits: nextUnits };
  }

  async getStockHistory(hospitalId: string) {
    const res = await this.db.query(
      `SELECT * FROM stock_transactions WHERE hospital_id=$1 ORDER BY created_at DESC LIMIT 50`,
      [hospitalId]
    );
    return res.rows;
  }

  async getStats() {
    // Independent subqueries or targeted joins to avoid CROSS JOIN multiplication
    const res = await this.db.query(`
      SELECT
        (SELECT COUNT(*) FROM requests WHERE status = 'FULFILLED' AND created_at > NOW() - INTERVAL '24 hours') as fulfilled_today,
        (SELECT COUNT(*) FROM requests WHERE status NOT IN ('FULFILLED','CANCELLED')) as active_requests,
        (SELECT COUNT(*) FROM donors WHERE status = 'ACTIVE') as active_donors,
        (SELECT AVG(EXTRACT(EPOCH FROM (fulfilled_at - created_at))/60) 
         FROM requests WHERE fulfilled_at IS NOT NULL AND status='FULFILLED' AND created_at > NOW() - INTERVAL '24 hours') as avg_fulfillment_minutes
    `);
    return res.rows[0];
  }

  async updateVerifiedRecipients(hospitalId: string, testEmail: string, testPhone: string) {
    await this.db.query(
      'UPDATE hospitals SET test_email=$1, test_phone=$2, updated_at=NOW() WHERE id=$3',
      [testEmail, testPhone, hospitalId],
    );
    return { success: true };
  }
}
