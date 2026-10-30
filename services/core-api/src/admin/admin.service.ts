import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import { MailService } from '../notifications/mail.service';

@Injectable()
export class AdminService {
  constructor(
    @Inject(DATABASE_POOL) private db: Pool,
    private mailService: MailService,
  ) {}

  async getPendingRegistrations() {
    const res = await this.db.query(`
      SELECT 
        u.id AS user_id,
        u.name,
        u.email,
        u.phone,
        u.role,
        u.registered_at,
        u.approval_status,
        d.id AS donor_id,
        d.blood_group,
        d.address,
        d.city,
        d.state,
        d.pincode,
        d.lat,
        d.lng,
        d.location_source,
        d.created_at AS donor_created_at
      FROM users u
      LEFT JOIN donors d ON d.user_id = u.id
      WHERE u.approval_status = 'PENDING' OR u.is_approved = FALSE OR d.approval_status = 'PENDING'
      ORDER BY COALESCE(u.registered_at, d.created_at) DESC
    `);
    return res.rows;
  }

  async approveRegistration(userId: string, approvedBy = 'System Administrator') {
    const userRes = await this.db.query('SELECT * FROM users WHERE id=$1', [userId]);
    if (!userRes.rows.length) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }
    const user = userRes.rows[0];

    // Update user approval
    await this.db.query(
      `UPDATE users 
       SET is_approved = TRUE, approval_status = 'APPROVED', approved_at = NOW(), approved_by = $1, updated_at = NOW()
       WHERE id = $2`,
      [approvedBy, userId]
    );

    // Update corresponding donor record to ACTIVE & APPROVED
    await this.db.query(
      `UPDATE donors 
       SET approval_status = 'APPROVED', status = 'ACTIVE' 
       WHERE user_id = $1`,
      [userId]
    );

    // Send Approval Email via AWS SES
    try {
      await this.mailService.sendAccountApprovedEmail(user.email, user.name);
    } catch (err) {
      console.warn('[AWS SES] Approval email error:', err.message);
    }

    return {
      success: true,
      message: `Account for ${user.name} (${user.email}) has been approved and granted login access.`,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        approval_status: 'APPROVED',
        is_approved: true,
      },
    };
  }

  async rejectRegistration(userId: string, reason = 'Administrative verification criteria not met') {
    const userRes = await this.db.query('SELECT * FROM users WHERE id=$1', [userId]);
    if (!userRes.rows.length) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }
    const user = userRes.rows[0];

    await this.db.query(
      `UPDATE users 
       SET is_approved = FALSE, approval_status = 'REJECTED', updated_at = NOW() 
       WHERE id = $1`,
      [userId]
    );

    await this.db.query(
      `UPDATE donors 
       SET approval_status = 'REJECTED', status = 'INACTIVE' 
       WHERE user_id = $1`,
      [userId]
    );

    return {
      success: true,
      message: `Registration for ${user.name} has been rejected.`,
      reason,
    };
  }
}
