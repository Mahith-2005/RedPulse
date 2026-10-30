import { Injectable, Inject } from '@nestjs/common';
import { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.module';

@Injectable()
export class DonorsService {
  constructor(@Inject(DATABASE_POOL) private db: Pool) {}

  async findAll() {
    const res = await this.db.query(`
      SELECT d.*, u.name, u.email, u.phone
      FROM donors d JOIN users u ON d.user_id = u.id
      ORDER BY d.ai_score DESC
    `);
    return res.rows;
  }

  async findByUserId(userId: string) {
    const res = await this.db.query(
      `SELECT d.*, u.name, u.email, u.phone
       FROM donors d JOIN users u ON d.user_id = u.id
       WHERE d.user_id = $1`,
      [userId],
    );
    return res.rows[0];
  }

  async findById(id: string) {
    const res = await this.db.query(
      `SELECT d.*, u.name, u.email, u.phone
       FROM donors d JOIN users u ON d.user_id = u.id
       WHERE d.id = $1`,
      [id],
    );
    return res.rows[0];
  }

  async updateLocation(userId: string, lat: number, lng: number) {
    await this.db.query(
      `UPDATE donors SET lat=$1, lng=$2, last_seen_at=NOW() WHERE user_id=$3`,
      [lat, lng, userId],
    );
  }

  async updateAvailability(userId: string, status: 'ACTIVE' | 'INACTIVE') {
    const res = await this.db.query(
      `UPDATE donors SET status=$1, last_seen_at=NOW() WHERE user_id=$2 RETURNING *`,
      [status, userId],
    );
    return res.rows[0];
  }

  async getDonationHistory(userId: string) {
    const res = await this.db.query(
      `SELECT dr.*, r.blood_group, r.urgency, r.created_at as request_date,
              h.name as hospital_name
       FROM donor_responses dr
       JOIN requests r ON dr.request_id = r.id
       JOIN donors d ON dr.donor_id = d.id
       JOIN hospitals h ON r.hospital_id = h.id
       WHERE d.user_id = $1
       ORDER BY dr.notified_at DESC LIMIT 20`,
      [userId],
    );
    return res.rows;
  }

  async updateScore(donorId: string, score: number) {
    await this.db.query(
      `UPDATE donors SET ai_score=$1 WHERE id=$2`,
      [score, donorId],
    );
  }

  async recordResponse(donorId: string, requestId: string, action: 'ACCEPTED' | 'REJECTED' | 'TIMEOUT', responseTimeSec: number, reason?: string) {
    await this.db.query(
      `UPDATE donor_responses SET action=$1, responded_at=NOW(), response_time_seconds=$2, reason=$3
       WHERE donor_id=$4 AND request_id=$5`,
      [action, responseTimeSec, reason || null, donorId, requestId],
    );

    if (action === 'ACCEPTED') {
      await this.db.query(
        `UPDATE donors SET total_accepted = total_accepted + 1,
         avg_response_time_seconds = (avg_response_time_seconds * total_accepted + $1) / (total_accepted + 1)
         WHERE id = $2`,
        [responseTimeSec, donorId],
      );
    } else if (action === 'REJECTED') {
      await this.db.query(`UPDATE donors SET total_rejected = total_rejected + 1 WHERE id=$1`, [donorId]);
    } else {
      await this.db.query(`UPDATE donors SET total_ignored = total_ignored + 1 WHERE id=$1`, [donorId]);
    }
  }

  async getEligibleDonorsInRadius(lat: number, lng: number, radiusKm: number, bloodGroups: string[]) {
    const radiusM = radiusKm * 1000;
    const res = await this.db.query(
      `SELECT d.*, u.name, u.phone,
              ST_Distance(d.location, ST_MakePoint($2, $1)::geography) / 1000 AS distance_km
       FROM donors d
       JOIN users u ON d.user_id = u.id
       WHERE d.location IS NOT NULL
         AND ST_DWithin(d.location, ST_MakePoint($2, $1)::geography, $3)
         AND d.blood_group = ANY($4::text[])
         AND d.status = 'ACTIVE'
         AND (d.last_donation_date IS NULL OR d.last_donation_date < NOW() - INTERVAL '90 days')
       ORDER BY distance_km ASC`,
      [lat, lng, radiusM, bloodGroups],
    );
    return res.rows;
  }

  async updateDonor(id: string, dto: {
    name?: string;
    phone?: string;
    bloodGroup?: string;
    status?: 'ACTIVE' | 'INACTIVE';
    lat?: number;
    lng?: number;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    locationSource?: 'GPS' | 'MANUAL';
  }) {
    const donorRes = await this.db.query('SELECT user_id FROM donors WHERE id=$1', [id]);
    if (!donorRes.rows.length) return null;
    const userId = donorRes.rows[0].user_id;

    if (dto.name || dto.phone) {
      const userUpdates: string[] = [];
      const userParams: any[] = [];
      if (dto.name) {
        userParams.push(dto.name);
        userUpdates.push(`name=$${userParams.length}`);
      }
      if (dto.phone) {
        userParams.push(dto.phone);
        userUpdates.push(`phone=$${userParams.length}`);
      }
      userParams.push(userId);
      await this.db.query(`UPDATE users SET ${userUpdates.join(', ')}, updated_at=NOW() WHERE id=$${userParams.length}`, userParams);
    }

    const donorUpdates: string[] = [];
    const donorParams: any[] = [];
    if (dto.bloodGroup) {
      donorParams.push(dto.bloodGroup);
      donorUpdates.push(`blood_group=$${donorParams.length}`);
    }
    if (dto.status) {
      donorParams.push(dto.status);
      donorUpdates.push(`status=$${donorParams.length}`);
    }
    if (dto.address !== undefined) {
      donorParams.push(dto.address);
      donorUpdates.push(`address=$${donorParams.length}`);
    }
    if (dto.city !== undefined) {
      donorParams.push(dto.city);
      donorUpdates.push(`city=$${donorParams.length}`);
    }
    if (dto.state !== undefined) {
      donorParams.push(dto.state);
      donorUpdates.push(`state=$${donorParams.length}`);
    }
    if (dto.pincode !== undefined) {
      donorParams.push(dto.pincode);
      donorUpdates.push(`pincode=$${donorParams.length}`);
    }
    if (dto.locationSource) {
      donorParams.push(dto.locationSource);
      donorUpdates.push(`location_source=$${donorParams.length}`);
    }
    if (dto.lat !== undefined && dto.lng !== undefined) {
      donorParams.push(dto.lat);
      donorUpdates.push(`lat=$${donorParams.length}`);
      donorParams.push(dto.lng);
      donorUpdates.push(`lng=$${donorParams.length}`);
      donorUpdates.push(`location=ST_MakePoint(${dto.lng}, ${dto.lat})::geography`);
      donorUpdates.push(`location_updated_at=NOW()`);
    }
    if (donorUpdates.length) {
      donorParams.push(id);
      await this.db.query(`UPDATE donors SET ${donorUpdates.join(', ')}, updated_at=NOW() WHERE id=$${donorParams.length}`, donorParams);
    }

    return this.findById(id);
  }

  async deleteDonor(id: string) {
    const donorRes = await this.db.query('SELECT user_id FROM donors WHERE id=$1', [id]);
    if (donorRes.rows.length) {
      const userId = donorRes.rows[0].user_id;
      // Delete donor record
      await this.db.query('DELETE FROM donors WHERE id=$1', [id]);
      // Also delete the associated user record to keep DB clean
      if (userId) {
        await this.db.query('DELETE FROM users WHERE id=$1', [userId]);
      }
    }
    return { success: true, id };
  }
}
