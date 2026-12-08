export interface Station {
  id: string;
  nameAr: string;
  nameFr: string;
  coords: [number, number]; // [lat, lng]
  congestionRate: number; // percentage 0 - 100
  waitingPassengers: number;
  isBlackSpot?: boolean;
  iotSensors: {
    apcOnline: boolean; // Automated Passenger Counter
    cameraOnline: boolean; // Smart CCTV density
    loraGatewaySignal: number; // dBm / %
    lastPingSecondsAgo: number;
  };
  routes: string[];
  lineCode?: string;
  directionAr?: string;
  stopOrder?: number;
}

export interface Bus {
  id: string;
  code: string;
  plateNumber: string;
  routeId: string;
  routeNameAr: string;
  lineCode?: '03' | '04' | '08' | '09';
  color?: string;
  coords: [number, number];
  heading: number; // in degrees 0-360
  progress?: number; // normalized 0.0 - 1.0 along route waypoints
  speedKmH: number;
  capacity: number;
  passengersCount: number;
  loadPercentage: number;
  status: 'normal' | 'crowded' | 'delayed' | 'relief_dispatched';
  driverNameAr: string;
  nextStationAr: string;
  nextStationId?: string;
  etaNextStationMinutes?: number;
  proximityAlert?: ProximityAlertItem | null;
  iotTelemetry: {
    gpsAccuracyMeters: number;
    rfidValidatorOk: boolean;
    fuelLevelPercentage: number;
    telematicsLatencyMs: number;
  };
}

export interface StationBusArrival {
  busId: string;
  busCode: string;
  lineCode: string;
  routeId: string;
  routeNameAr: string;
  color: string;
  etaMinutes: number;
  distanceMeters: number;
  loadPercentage: number;
  status: Bus['status'];
  delayMinutes: number;
  hasBlackSpotDelay: boolean;
}

export interface RouteData {
  id: string;
  code: string;
  nameAr: string;
  nameFr: string;
  color: string;
  waypoints: [number, number][];
  stations: string[];
  frequencyMinutes: number;
  activeBusesCount: number;
}

export type CongestionType =
  | 'passenger_od_pressure'
  | 'motor_traffic_junction'
  | 'corridor_parking_pedestrian';

export type BeturLevelOfService = 'LOS D' | 'LOS E' | 'LOS F';

export interface BlackSpotJsonRecord {
  id: string;
  nameAr: string;
  nameFr: string;
  busLines: ('03' | '04' | '08' | '09')[];
  officialLineCode?: string;
  directionAr?: string;
  congestionType: CongestionType;
  congestionTypeAr: string;
  beturCode?: string;
  beturCategoryAr?: string;
  levelOfService?: BeturLevelOfService;
  peakCongestionRate: number;
  estimatedDelayMinutes: number;
  alertRadiusMeters: number;
  coords: [number, number];
  alternativeRouteAr: string;
  descriptionAr: string;
}

export interface ProximityAlertItem {
  blackSpotId: string;
  nameAr: string;
  distanceMeters: number;
  alertRadiusMeters: number;
  status: 'inside_zone' | 'approaching';
  busLines: string[];
  congestionType: CongestionType;
  congestionTypeAr: string;
  beturCode?: string;
  beturCategoryAr?: string;
  levelOfService?: BeturLevelOfService;
  effectiveCongestionRate: number;
  expectedDelayMinutes: number;
  alternativeRouteAr: string;
  driverAlertAr: string;
  passengerAlertAr: string;
}

export interface ProximityCheckResult {
  hasAlert: boolean;
  isPeakHour: boolean;
  totalExpectedDelayMinutes: number;
  closestAlert: ProximityAlertItem | null;
  alerts: ProximityAlertItem[];
}

export interface BlackSpotAlert {
  id: string;
  stationId: string;
  stationNameAr: string;
  stationNameFr: string;
  coords: [number, number];
  alertTitleAr: string;
  alertSubtitleAr: string;
  congestionRate: number;
  waitingPassengers: number;
  estimatedDelayMinutes: number;
  severity: 'critical' | 'high' | 'moderate';
  detectedTimeAr: string;
  rootCauseAr: string;
  recommendedActionAr: string;
  isMitigated: boolean;
  baselineCongestionRate?: number;
  baselineWaitingPassengers?: number;
  congestionLevelLabelAr?: string;
  busLines?: string[];
  officialLineCode?: string;
  directionAr?: string;
  congestionType?: CongestionType;
  congestionTypeAr?: string;
  beturCode?: string;
  beturCategoryAr?: string;
  levelOfService?: BeturLevelOfService;
  alternativeRouteAr?: string;
  alertRadiusMeters?: number;
  iotStatus?: {
    apcOnline: boolean;
    cameraOnline: boolean;
    loraSignal: number;
    latencyMs: number;
  };
}

export interface IoTSummary {
  totalDevices: number;
  onlineDevices: number;
  activeBusesGps: number;
  apcSensorsOnline: number;
  smartCamerasOnline: number;
  averageLatencyMs: number;
  loraGatewaysActive: number;
}

export interface PeakHourData {
  hour: string;
  hourAr: string;
  passengerDemand: number;
  busCapacity: number;
  congestionLevel: number; // 0-100%
  isPeak?: boolean;
}
