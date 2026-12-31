INSERT INTO wards (code,name,latitude,longitude,population) VALUES
('W-01','Central Ward',28.4089,77.3178,42000),
('W-02','East Garden Ward',28.4162,77.3298,36000),
('W-03','Riverbend Ward',28.3994,77.3331,31000),
('W-04','North Market Ward',28.4234,77.3112,47000);
INSERT INTO neighbourhoods (ward_id,name,reporting_access) SELECT w.id,v.name,v.access FROM wards w JOIN (VALUES
('W-01','Civic Centre',78.0),('W-01','Old Colony',42.0),
('W-02','East Park',28.0),('W-02','Shanti Enclave',55.0),
('W-03','Riverbend',34.0),('W-03','Lake View',63.0),
('W-04','North Market',81.0),('W-04','Mill Road',31.0)
) AS v(code,name,access) ON w.code=v.code;
INSERT INTO reports (report_code,ward_id,neighbourhood_id,category,description,latitude,longitude) SELECT v.code,w.id,n.id,v.category,v.description,v.lat,v.lng FROM (VALUES
('NL-1001','W-01','Civic Centre','Waste','Overflowing community bin near the bus stop',28.4098,77.3172),
('NL-1002','W-01','Civic Centre','Road','Large pothole near the market entrance',28.4078,77.3190),
('NL-1003','W-01','Civic Centre','Drainage','Water collecting near the main drain',28.4102,77.3162),
('NL-1004','W-01','Old Colony','Waste','Garbage not collected for two days',28.4058,77.3158),
('NL-1005','W-01','Old Colony','Streetlight','Streetlight is not working near the lane',28.4064,77.3149),
('NL-1006','W-02','Shanti Enclave','Road','Road surface is broken near the school',28.4170,77.3312),
('NL-1007','W-02','Shanti Enclave','Waste','Waste pile beside the community park',28.4151,77.3305),
('NL-1008','W-03','Lake View','Drainage','Drain is blocked after rainfall',28.4002,77.3342),
('NL-1009','W-04','North Market','Road','Potholes on the market road',28.4241,77.3105),
('NL-1010','W-04','North Market','Streetlight','Two streetlights are not working',28.4228,77.3121),
('NL-1011','W-04','North Market','Waste','Overflowing bin near shops',28.4238,77.3099),
('NL-1012','W-04','Mill Road','Drainage','Waterlogging reported near the crossing',28.4215,77.3138)
) AS v(code,ward_code,neighbourhood,category,description,lat,lng)
JOIN wards w ON w.code=v.ward_code
JOIN neighbourhoods n ON n.ward_id=w.id AND n.name=v.neighbourhood;
INSERT INTO observations (ward_id,neighbourhood_id,category,note,latitude,longitude,source_type,reliability,severity,observed_at)
SELECT w.id,n.id,v.category,v.note,v.lat,v.lng,v.source_type,v.reliability,v.severity,now() - (v.days_ago || ' days')::interval
FROM (VALUES
('W-02','East Park','Waste','Field team noted a persistent waste pile beside a residential lane',28.4168,77.3289,'field observation',0.92,4,1),
('W-02','East Park','Drainage','Public works log mentions a recurring blocked drain',28.4159,77.3278,'public civic record',0.82,5,3),
('W-03','Riverbend','Waste','Field observation reports an uncollected waste point',28.3989,77.3325,'field observation',0.88,4,2),
('W-03','Riverbend','Road','Maintenance note records a damaged road segment',28.3998,77.3340,'public civic record',0.78,3,5),
('W-04','Mill Road','Drainage','Field team observed water accumulation near a drain',28.4211,77.3145,'field observation',0.90,5,1),
('W-01','Old Colony','Waste','Neighbourhood walk-through noted a second waste hotspot',28.4049,77.3163,'field observation',0.84,3,4),
('W-02','Shanti Enclave','Streetlight','Maintenance register notes a light outage',28.4178,77.3320,'public civic record',0.76,2,6)
) AS v(ward_code,neighbourhood,category,note,lat,lng,source_type,reliability,severity,days_ago)
JOIN wards w ON w.code=v.ward_code
JOIN neighbourhoods n ON n.ward_id=w.id AND n.name=v.neighbourhood;
INSERT INTO ground_truth_issues (ward_id,neighbourhood_id,category,latitude,longitude,issue_key)
SELECT w.id,n.id,v.category,v.lat,v.lng,v.issue_key FROM (VALUES
('W-01','Civic Centre','Waste',28.4098,77.3172,'GT-01'),
('W-01','Civic Centre','Road',28.4078,77.3190,'GT-02'),
('W-01','Old Colony','Waste',28.4049,77.3163,'GT-03'),
('W-02','East Park','Waste',28.4168,77.3289,'GT-04'),
('W-02','East Park','Drainage',28.4159,77.3278,'GT-05'),
('W-02','Shanti Enclave','Road',28.4170,77.3312,'GT-06'),
('W-03','Riverbend','Waste',28.3989,77.3325,'GT-07'),
('W-03','Riverbend','Road',28.3998,77.3340,'GT-08'),
('W-04','Mill Road','Drainage',28.4211,77.3145,'GT-09'),
('W-04','North Market','Streetlight',28.4228,77.3121,'GT-10')
) AS v(ward_code,neighbourhood,category,lat,lng,issue_key)
JOIN wards w ON w.code=v.ward_code
JOIN neighbourhoods n ON n.ward_id=w.id AND n.name=v.neighbourhood;