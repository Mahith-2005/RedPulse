import { Pool } from 'pg';
import { MatchingService } from '../matching/matching.service';
import { DonorsService } from '../donors/donors.service';
import { NotificationsService } from '../notifications/notifications.service';
import { HospitalsService } from '../hospitals/hospitals.service';
export declare class RequestsService {
    private db;
    private matchingService;
    private donorsService;
    private notificationsService;
    private hospitalsService;
    constructor(db: Pool, matchingService: MatchingService, donorsService: DonorsService, notificationsService: NotificationsService, hospitalsService: HospitalsService);
    createRequest(dto: {
        hospitalId: string;
        bloodGroup: string;
        urgency: string;
        lat: number;
        lng: number;
        unitsNeeded?: number;
        notes?: string;
        patientName?: string;
        patientPhone?: string;
        hospitalName?: string;
        hospitalAddress?: string;
        city?: string;
        state?: string;
        pincode?: string;
    }): Promise<any>;
    fulfillInternally(requestId: string, hospitalId: string, bloodGroup: string, units: number): Promise<boolean>;
    getAll(filters?: {
        status?: string;
        hospitalId?: string;
    }): Promise<any[]>;
    getById(id: string): Promise<any>;
    respondToRequest(requestId: string, donorUserId: string, action: 'ACCEPTED' | 'REJECTED', reason?: string): Promise<{
        success: boolean;
        action: "REJECTED" | "ACCEPTED";
        requestId: string;
        donorId: any;
        reason: string | undefined;
    }>;
    cancelRequest(id: string): Promise<{
        success: boolean;
    }>;
    getDonorResponsesForRequest(requestId: string): Promise<any[]>;
}
