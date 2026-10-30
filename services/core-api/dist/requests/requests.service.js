"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RequestsService = void 0;
const common_1 = require("@nestjs/common");
const pg_1 = require("pg");
const database_module_1 = require("../database/database.module");
const matching_service_1 = require("../matching/matching.service");
const donors_service_1 = require("../donors/donors.service");
const notifications_service_1 = require("../notifications/notifications.service");
const hospitals_service_1 = require("../hospitals/hospitals.service");
const scoring_engine_1 = require("../matching/scoring.engine");
let RequestsService = class RequestsService {
    db;
    matchingService;
    donorsService;
    notificationsService;
    hospitalsService;
    constructor(db, matchingService, donorsService, notificationsService, hospitalsService) {
        this.db = db;
        this.matchingService = matchingService;
        this.donorsService = donorsService;
        this.notificationsService = notificationsService;
        this.hospitalsService = hospitalsService;
    }
    async createRequest(dto) {
        const hospitalQuery = await this.db.query('SELECT * FROM hospitals WHERE id=$1', [dto.hospitalId]);
        if (!hospitalQuery.rows.length)
            throw new common_1.NotFoundException('Hospital not found');
        const hospital = hospitalQuery.rows[0];
        const requestedUnits = Math.max(1, dto.unitsNeeded ?? 1);
        const hospitalName = dto.hospitalName || hospital.name;
        const hospitalAddress = dto.hospitalAddress || hospital.address;
        const city = dto.city || hospital.city || 'Mumbai';
        const state = dto.state || hospital.state || 'Maharashtra';
        const pincode = dto.pincode || hospital.pincode || '';
        let bloodStock = hospital.blood_stock;
        if (typeof bloodStock === 'string') {
            try {
                bloodStock = JSON.parse(bloodStock);
            }
            catch (e) {
                bloodStock = {};
            }
        }
        bloodStock = bloodStock || {};
        const availableExactUnits = bloodStock[dto.bloodGroup] || 0;
        if (availableExactUnits >= requestedUnits) {
            bloodStock[dto.bloodGroup] -= requestedUnits;
            await this.db.query('UPDATE hospitals SET blood_stock=$1, updated_at=NOW() WHERE id=$2', [JSON.stringify(bloodStock), dto.hospitalId]);
            await this.hospitalsService.recordStockTransaction(dto.hospitalId, dto.bloodGroup, -requestedUnits, 'EMERGENCY_FULFILL', `Fulfilled emergency request for patient: ${dto.patientName || 'Emergency Patient'}`);
            const finalNotes = `(Fulfilled internally from hospital stock: ${requestedUnits} units)\n${dto.notes || ''}`;
            const res = await this.db.query(`INSERT INTO requests (
          hospital_id, patient_name, patient_phone, hospital_name, hospital_address, city, state, pincode,
          blood_group, urgency, lat, lng, units_needed, fulfilled_stock_units, remaining_donor_units, notes, status, fulfilled_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'FULFILLED', NOW())
        RETURNING *`, [
                dto.hospitalId, dto.patientName || null, dto.patientPhone || null, hospitalName, hospitalAddress, city, state, pincode,
                dto.bloodGroup, dto.urgency, dto.lat, dto.lng, requestedUnits, requestedUnits, 0, finalNotes
            ]);
            const request = res.rows[0];
            this.notificationsService.broadcastBloodStock(dto.hospitalId, bloodStock);
            this.notificationsService.broadcastRequestUpdate(request.id, 'FULFILLED', null);
            this.notificationsService.notifyRequester({
                hospitalName,
                bloodGroup: dto.bloodGroup,
                urgency: dto.urgency,
                isInStock: true,
                phone: dto.patientPhone || hospital.contact_phone || null,
            });
            return {
                ...request,
                fulfilledFromStock: requestedUnits,
                remainingShortage: 0,
                alternativeHospitals: [],
                message: `Emergency request fulfilled completely from ${hospitalName} inventory.`
            };
        }
        const usableFromTarget = Math.min(requestedUnits, Math.max(0, availableExactUnits));
        const remainingShortage = requestedUnits - usableFromTarget;
        if (usableFromTarget > 0) {
            bloodStock[dto.bloodGroup] -= usableFromTarget;
            await this.db.query('UPDATE hospitals SET blood_stock=$1, updated_at=NOW() WHERE id=$2', [JSON.stringify(bloodStock), dto.hospitalId]);
            await this.hospitalsService.recordStockTransaction(dto.hospitalId, dto.bloodGroup, -usableFromTarget, 'EMERGENCY_FULFILL', `Partial fulfillment (${usableFromTarget} units) for patient: ${dto.patientName || 'Emergency Patient'}`);
            this.notificationsService.broadcastBloodStock(dto.hospitalId, bloodStock);
        }
        let alternativeHospitals = [];
        try {
            alternativeHospitals = await this.hospitalsService.searchStockAcrossHospitals({
                bloodGroup: dto.bloodGroup,
                unitsNeeded: remainingShortage,
                lat: dto.lat,
                lng: dto.lng,
                excludeHospitalId: dto.hospitalId,
            });
        }
        catch (e) {
            console.warn('[SEARCH_STOCK] Alternative hospital search failed:', e);
        }
        const notePrefix = usableFromTarget > 0
            ? `(Partial stock: ${usableFromTarget} units from ${hospitalName}. Shortage: ${remainingShortage} units)\n`
            : `(Zero stock at ${hospitalName}. Full requirement: ${remainingShortage} units)\n`;
        const finalNotes = notePrefix + (dto.notes || '');
        const res = await this.db.query(`INSERT INTO requests (
        hospital_id, patient_name, patient_phone, hospital_name, hospital_address, city, state, pincode,
        blood_group, urgency, lat, lng, units_needed, fulfilled_stock_units, remaining_donor_units, fulfilled_hospitals, notes, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 'MATCHING')
      RETURNING *`, [
            dto.hospitalId, dto.patientName || null, dto.patientPhone || null, hospitalName, hospitalAddress, city, state, pincode,
            dto.bloodGroup, dto.urgency, dto.lat, dto.lng, requestedUnits, usableFromTarget, remainingShortage, JSON.stringify(alternativeHospitals), finalNotes
        ]);
        const request = res.rows[0];
        this.matchingService.startMatching(request.id, dto.lat, dto.lng, dto.bloodGroup, dto.urgency, hospitalName);
        this.notificationsService.notifyRequester({
            hospitalName,
            bloodGroup: dto.bloodGroup,
            urgency: dto.urgency,
            isInStock: false,
            phone: dto.patientPhone || hospital.contact_phone || null,
        });
        return {
            ...request,
            fulfilledFromStock: usableFromTarget,
            remainingShortage,
            alternativeHospitals,
            message: usableFromTarget > 0
                ? `${usableFromTarget} unit(s) reserved from ${hospitalName}. Broadcasting for remaining ${remainingShortage} unit(s).`
                : `Requested blood unavailable at ${hospitalName}. Searching alternative hospitals & broadcasting to nearby donors.`
        };
    }
    async fulfillInternally(requestId, hospitalId, bloodGroup, units) {
        const hospitalQuery = await this.db.query('SELECT blood_stock FROM hospitals WHERE id=$1', [hospitalId]);
        let bloodStock = hospitalQuery.rows[0]?.blood_stock || {};
        if (typeof bloodStock === 'string')
            bloodStock = JSON.parse(bloodStock);
        if ((bloodStock[bloodGroup] || 0) < units)
            return false;
        bloodStock[bloodGroup] -= units;
        await this.db.query('UPDATE hospitals SET blood_stock=$1 WHERE id=$2', [JSON.stringify(bloodStock), hospitalId]);
        await this.db.query(`UPDATE requests SET status='FULFILLED', fulfilled_at=NOW(), 
              notes=COALESCE(notes, '') || '\n(Reactive fulfillment from manual stock update)'
       WHERE id=$1`, [requestId]);
        this.notificationsService.broadcastBloodStock(hospitalId, bloodStock);
        this.notificationsService.broadcastRequestUpdate(requestId, 'FULFILLED', null);
        return true;
    }
    async getAll(filters) {
        let query = `
      SELECT r.*, h.name as hospital_name, h.lat as hospital_lat, h.lng as hospital_lng,
             u.name as donor_name, u.phone as donor_phone, d.blood_group as donor_blood_group
      FROM requests r
      JOIN hospitals h ON r.hospital_id = h.id
      LEFT JOIN donors d ON r.matched_donor_id = d.id
      LEFT JOIN users u ON d.user_id = u.id
    `;
        const params = [];
        const conditions = [];
        if (filters?.status) {
            conditions.push(`r.status = $${params.length + 1}`);
            params.push(filters.status);
        }
        if (filters?.hospitalId) {
            conditions.push(`r.hospital_id = $${params.length + 1}`);
            params.push(filters.hospitalId);
        }
        if (conditions.length)
            query += ` WHERE ${conditions.join(' AND ')}`;
        query += ' ORDER BY r.created_at DESC';
        const res = await this.db.query(query, params);
        return res.rows;
    }
    async getById(id) {
        const res = await this.db.query(`SELECT r.*, h.name as hospital_name,
              d.blood_group as donor_blood_group, u.name as donor_name, u.phone as donor_phone
       FROM requests r
       JOIN hospitals h ON r.hospital_id = h.id
       LEFT JOIN donors d ON r.matched_donor_id = d.id
       LEFT JOIN users u ON d.user_id = u.id
       WHERE r.id = $1`, [id]);
        if (!res.rows.length)
            throw new common_1.NotFoundException('Request not found');
        return res.rows[0];
    }
    async respondToRequest(requestId, donorUserId, action, reason) {
        const donorRes = await this.db.query('SELECT * FROM donors WHERE user_id=$1', [donorUserId]);
        if (!donorRes.rows.length)
            throw new common_1.BadRequestException('Donor profile not found');
        const donor = donorRes.rows[0];
        const request = await this.getById(requestId);
        const isMatchedDonor = request.status === 'MATCHED' && request.matched_donor_id === donor.id;
        if (request.status !== 'MATCHING' && request.status !== 'PENDING' && !isMatchedDonor) {
            throw new common_1.BadRequestException('Request is no longer available');
        }
        if (!(0, scoring_engine_1.isBloodCompatible)(donor.blood_group, request.blood_group)) {
            throw new common_1.BadRequestException(`Donor blood group ${donor.blood_group} is not medically compatible with recipient requirement ${request.blood_group}`);
        }
        const notifRes = await this.db.query(`SELECT *, EXTRACT(EPOCH FROM (NOW() - notified_at)) as elapsed_seconds
       FROM donor_responses WHERE request_id=$1 AND donor_id=$2`, [requestId, donor.id]);
        let elapsed = 10;
        if (notifRes.rows.length) {
            if (notifRes.rows[0].action !== 'PENDING' && !(notifRes.rows[0].action === 'ACCEPTED' && action === 'REJECTED')) {
                throw new common_1.BadRequestException('Already responded');
            }
            elapsed = parseFloat(notifRes.rows[0].elapsed_seconds) || 10;
        }
        else {
            await this.db.query(`INSERT INTO donor_responses (request_id, donor_id, action, notified_radius_km)
         VALUES ($1, $2, 'PENDING', 5)
         ON CONFLICT (request_id, donor_id) DO NOTHING`, [requestId, donor.id]);
        }
        await this.donorsService.recordResponse(donor.id, requestId, action, elapsed, reason);
        if (action === 'ACCEPTED') {
            await this.matchingService.acceptRequest(requestId, donor.id);
            const requestData = await this.db.query('SELECT * FROM requests WHERE id=$1', [requestId]);
            const req = requestData.rows[0];
            const donorLat = donor.lat || 17.3850;
            const donorLng = donor.lng || 78.4867;
            await this.db.query(`INSERT INTO tracking_sessions (request_id, donor_id, donor_lat, donor_lng, hospital_lat, hospital_lng)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT DO NOTHING`, [requestId, donor.id, donorLat, donorLng, req.lat, req.lng]);
            const userRes = await this.db.query('SELECT name, phone FROM users WHERE id=$1', [donor.user_id]);
            const donorUser = userRes.rows[0] || {};
            this.notificationsService.broadcastRequestUpdate(requestId, 'MATCHED', {
                donorId: donor.id,
                donorName: donorUser.name,
                donorPhone: donorUser.phone,
                donorBloodGroup: donor.blood_group,
            });
        }
        else if (action === 'REJECTED') {
            if (request.matched_donor_id === donor.id) {
                await this.db.query(`UPDATE requests SET status='MATCHING', matched_donor_id=NULL WHERE id=$1`, [requestId]);
                await this.db.query(`DELETE FROM tracking_sessions WHERE request_id=$1`, [requestId]);
                this.notificationsService.broadcastRequestUpdate(requestId, 'MATCHING', {
                    cancelledByDonor: true,
                    donorId: donor.id,
                    reason,
                });
            }
        }
        return { success: true, action, requestId, donorId: donor.id, reason };
    }
    async cancelRequest(id) {
        this.matchingService.cancelMatching(id);
        await this.db.query(`UPDATE requests SET status='CANCELLED' WHERE id=$1`, [id]);
        this.notificationsService.broadcastRequestUpdate(id, 'CANCELLED', null);
        return { success: true };
    }
    async getDonorResponsesForRequest(requestId) {
        const res = await this.db.query(`SELECT dr.*, u.name, d.blood_group, d.ai_score,
              ST_Distance(d.location, r.location) / 1000 as distance_km
       FROM donor_responses dr
       JOIN donors d ON dr.donor_id = d.id
       JOIN users u ON d.user_id = u.id
       JOIN requests r ON dr.request_id = r.id
       WHERE dr.request_id = $1
       ORDER BY d.ai_score DESC`, [requestId]);
        return res.rows;
    }
};
exports.RequestsService = RequestsService;
exports.RequestsService = RequestsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(database_module_1.DATABASE_POOL)),
    __metadata("design:paramtypes", [pg_1.Pool,
        matching_service_1.MatchingService,
        donors_service_1.DonorsService,
        notifications_service_1.NotificationsService,
        hospitals_service_1.HospitalsService])
], RequestsService);
//# sourceMappingURL=requests.service.js.map