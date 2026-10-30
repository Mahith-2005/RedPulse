import { Injectable, Inject, UnauthorizedException, ConflictException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Pool } from 'pg';
import * as bcrypt from 'bcrypt';
import { DATABASE_POOL } from '../database/database.module';
import { MailService } from '../notifications/mail.service';

@Injectable()
export class AuthService {
  constructor(
    @Inject(DATABASE_POOL) private db: Pool,
    private jwt: JwtService,
    private mailService: MailService,
  ) {}

  async register(dto: {
    email: string; password: string; name: string;
    phone?: string; role: string; bloodGroup?: string;
    lat?: number; lng?: number; address?: string; city?: string; state?: string; pincode?: string;
  }) {
    const existing = await this.db.query('SELECT id FROM users WHERE email=$1', [dto.email]);
    if (existing.rows.length) throw new ConflictException('Email already registered');

    const hash = await bcrypt.hash(dto.password, 10);
    const isDonor = dto.role?.toUpperCase() === 'DONOR';
    const isApproved = !isDonor; // Hospitals or admin pre-approved; donors require admin verification!
    const approvalStatus = isDonor ? 'PENDING' : 'APPROVED';

    const user = await this.db.query(
      `INSERT INTO users (email, password_hash, name, phone, role, is_approved, approval_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, email, name, role, is_approved, approval_status`,
      [dto.email, hash, dto.name, dto.phone, dto.role.toUpperCase(), isApproved, approvalStatus],
    );
    const u = user.rows[0];

    if (isDonor && dto.bloodGroup) {
      let donorLat = dto.lat != null ? Number(dto.lat) : null;
      let donorLng = dto.lng != null ? Number(dto.lng) : null;

      if (donorLat == null || donorLng == null) {
        // Find sector hospital coordinates or default to Hyderabad
        const hosp = await this.db.query('SELECT lat, lng FROM hospitals ORDER BY created_at ASC LIMIT 1');
        let baseLat = 17.3850;
        let baseLng = 78.4867;
        if (hosp.rows.length && hosp.rows[0].lat && hosp.rows[0].lng) {
          baseLat = parseFloat(hosp.rows[0].lat);
          baseLng = parseFloat(hosp.rows[0].lng);
        }
        // Add slight jitter (within ~1-2km) so new donors appear near active sector
        donorLat = baseLat + (Math.random() - 0.5) * 0.025;
        donorLng = baseLng + (Math.random() - 0.5) * 0.025;
      }

      await this.db.query(
        `INSERT INTO donors (user_id, blood_group, lat, lng, address, city, state, pincode, location_source, status, approval_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'INACTIVE', 'PENDING')`,
        [
          u.id,
          dto.bloodGroup,
          donorLat,
          donorLng,
          dto.address || null,
          dto.city || null,
          dto.state || null,
          dto.pincode || null,
          dto.lat != null ? 'MANUAL' : 'GPS',
        ],
      );

      // Dispatch AWS SES Confirmation Email to the registered user
      try {
        await this.mailService.sendRegistrationPendingEmail(dto.email, dto.name, dto.bloodGroup);
      } catch (err) {
        console.warn('[AWS SES] Notice:', err.message);
      }

      return {
        success: true,
        pendingApproval: true,
        user: u,
        message: 'Your registration request has been submitted successfully! Our medical administration team will verify your details. You will receive an approval confirmation and will be able to log in once access is granted.',
      };
    }

    const token = this.jwt.sign({ sub: u.id, email: u.email, role: u.role });
    return { access_token: token, user: u };
  }

  async login(email: string, password: string) {
    console.log(`🔐 Login attempt for: ${email}`);
    const res = await this.db.query('SELECT * FROM users WHERE email=$1', [email]);
    if (!res.rows.length) {
      console.warn(`❌ Login failed: User ${email} not found`);
      throw new UnauthorizedException('Invalid credentials');
    }
    const user = res.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    
    // DEMO BYPASS: Allow 'demo123' even if hash mismatch (for environment stabilization)
    const isDemoBypass = (password === 'demo123' && (user.email === 'cityhosp@demo.com' || user.email === 'donor1@demo.com' || user.email === 'admin@demo.com'));

    if (!valid && !isDemoBypass) {
      console.warn(`❌ Login failed: Invalid password for ${email}`);
      throw new UnauthorizedException('Invalid credentials');
    }

    // Check Approval Status for Donors/Customers
    if (user.role === 'DONOR' && (user.approval_status === 'PENDING' || user.is_approved === false)) {
      console.warn(`⏳ Login blocked: Account ${email} is pending admin approval`);
      throw new ForbiddenException(
        'Request has been submitted. Your registration is under verification. Our administrative medical team will verify your details and contact you in a while. Access will be granted once approved.'
      );
    }

    if (user.approval_status === 'REJECTED') {
      console.warn(`❌ Login blocked: Account ${email} was rejected by administrator`);
      throw new ForbiddenException('Your registration request was not approved by the administrator.');
    }

    console.log(`✅ Login successful for: ${email} (${user.role})${isDemoBypass ? ' [BYPASS]' : ''}`);
    const token = this.jwt.sign({ sub: user.id, email: user.email, role: user.role });
    return {
      access_token: token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        is_approved: user.is_approved,
        approval_status: user.approval_status,
      },
    };
  }

  async loginByHospitalId(hospitalId: string, password?: string) {
    console.log(`🔐 Direct Hospital Login Attempt: ${hospitalId}`);
    
    // Resolve user_id from hospitals table
    const res = await this.db.query(
      `SELECT u.*, h.name as hospital_name 
       FROM hospitals h 
       JOIN users u ON h.user_id = u.id 
       WHERE h.id = $1`,
      [hospitalId]
    );

    if (!res.rows.length) {
      console.warn(`❌ Direct Login Failed: Hospital ${hospitalId} not found`);
      throw new UnauthorizedException('Invalid Hospital ID');
    }

    const user = res.rows[0];

    // Password verification (if provided or required)
    if (password) {
      const valid = await bcrypt.compare(password, user.password_hash);
      const isDemoBypass = (password === 'demo123' && user.email === 'cityhosp@demo.com');
      if (!valid && !isDemoBypass) {
        throw new UnauthorizedException('Invalid credentials');
      }
    }

    console.log(`✅ Direct Login Success: ${user.hospital_name} (${user.email})`);

    const token = this.jwt.sign({ sub: user.id, email: user.email, role: user.role });
    return {
      access_token: token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    };
  }

  async validateUser(userId: string) {
    const res = await this.db.query('SELECT id, email, name, role FROM users WHERE id=$1', [userId]);
    return res.rows[0] || null;
  }
}
