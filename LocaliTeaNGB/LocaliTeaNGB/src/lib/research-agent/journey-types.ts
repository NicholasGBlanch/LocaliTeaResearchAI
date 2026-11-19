import type { AllowedModes } from './travel-modes';
export type Preference = 'fastest' | 'fewest_transfers' | 'cheapest';
export type JourneyRequest = { origin: string; destination: string; date: string; preference: Preference; modes?: AllowedModes };
export type City = { name: string; country: string; countryCode: string; latitude: number; longitude: number; timezone?: string; region?: string };
export type Mode = 'air' | 'train' | 'bus' | 'public' | 'car' | 'walk';
export type JourneyLink = { label: string; url: string };
export type Point = { latitude:number; longitude:number };
export type Coordinate = [number,number];
export type RouteGeometry = {coordinates:Coordinate[]; quality:'routed'|'road_estimate'|'rail_network'|'approximate'; source:string};
export type MapFeature = {type:'Feature';properties:{segmentId:string;mode:Mode;label:string;step:number;quality:string;source?:string};geometry:{type:'LineString';coordinates:Coordinate[]}|{type:'Point';coordinates:Coordinate}};
export type JourneyMap = {type:'FeatureCollection';features:MapFeature[]};
export type JourneySegment = {
  id: string; mode: Mode; alternative?: boolean; from: string; to: string; service: string;
  durationMinutes: number | null;
  status: 'timetable' | 'estimate' | 'search' | 'unavailable';
  departure?: string; arrival?: string;
  fromPoint?:Point; toPoint?:Point; geometry?:RouteGeometry;
  notes: string[]; links: JourneyLink[]; source?: string;
};
export type FlightSearch = { fromCode: string; fromName: string; toCode: string; toName: string; estimatedMinutes: number; url: string; primary: boolean };
export type JourneyPlan = {
  kind: 'swiss-journey'; origin: City; destination: City; date: string; preference: Preference;
  createdAt: string; status: 'draft' | 'ground_route' | 'incomplete' | 'unavailable';
  allowedModes:AllowedModes; gaps:{from:string;to:string;reason:string}[]; map?:JourneyMap;
  title: string; summary: string; segments: JourneySegment[]; flightSearches: FlightSearch[];
  duration: { minutes: number; complete: boolean; label: string };
  warnings: string[]; research: { phase: string; detail: string; status: 'checked' | 'unavailable' | 'search_links' | 'disabled' }[];
  sources: { label: string; url: string }[];
};
