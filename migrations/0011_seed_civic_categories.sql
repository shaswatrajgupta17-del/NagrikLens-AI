INSERT INTO app_categories(name,subcategory,description,sort_order) VALUES
 ('Waste','Garbage dump','Waste dumped in a public area',10),
 ('Waste','Garbage vehicle not arrived','Scheduled waste collection missed',11),
 ('Waste','Dustbin not cleaned','Public bin requires cleaning',12),
 ('Waste','Sweeping not completed','Road or public space not swept',13),
 ('Waste','Dead animal','Dead animal requiring safe municipal removal',14),
 ('Waste','Public toilet cleaning','Public toilet cleaning required',15),
 ('Waste','Public toilet blockage','Public toilet or facility blocked',16),
 ('Drainage','Blocked drain','Drainage inlet or channel blocked',20),
 ('Drainage','Overflowing drain','Drain overflowing into a public area',21),
 ('Drainage','Waterlogging','Standing water or waterlogging',22),
 ('Drainage','Sewage overflow','Sewage overflow in public area',23),
 ('Drainage','Water supply problem','Water supply concern',24),
 ('Road','Pothole','Road surface pothole',30),
 ('Road','Broken road','Damaged road surface',31),
 ('Road','Damaged footpath','Footpath or pedestrian surface damage',32),
 ('Road','Damaged public infrastructure','Public infrastructure damaged',33),
 ('Road','Encroachment','Possible public-space encroachment for review',34),
 ('Streetlight','Broken streetlight','Streetlight not working',40),
 ('Streetlight','Non-functional street lighting','Lighting not working in public area',41),
 ('Streetlight','Damaged electrical infrastructure','Visible damaged public lighting infrastructure',42),
 ('Other','General civic issue','Other civic concern requiring categorisation',50)
ON CONFLICT(name,subcategory) DO NOTHING;
CREATE TABLE IF NOT EXISTS issue_rereports (
  id BIGSERIAL PRIMARY KEY,
  report_id BIGINT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(report_id,user_id)
);
