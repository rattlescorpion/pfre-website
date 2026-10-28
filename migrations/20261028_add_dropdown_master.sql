-- PFRE configurable dropdown master.
-- Additive migration: does not alter or delete existing property records.
-- Run manually in the Neon SQL Editor after reviewing the application changes.

BEGIN;

CREATE TABLE IF NOT EXISTS dropdown_master (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  field_key VARCHAR(64) NOT NULL,
  value VARCHAR(150) NOT NULL,
  label VARCHAR(150) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Prevent duplicate options within a field, ignoring letter case and surrounding spaces.
CREATE UNIQUE INDEX IF NOT EXISTS dropdown_master_field_value_unique
  ON dropdown_master (field_key, LOWER(BTRIM(value)));

CREATE INDEX IF NOT EXISTS dropdown_master_active_sort_idx
  ON dropdown_master (field_key, is_active, sort_order, label);

-- Seed common values without replacing anything an administrator may already have customized.
INSERT INTO dropdown_master (field_key, value, label, sort_order)
VALUES
  ('bhk', '1', '1 BHK', 10),
  ('bhk', '2', '2 BHK', 20),
  ('bhk', '3', '3 BHK', 30),
  ('bhk', '4', '4 BHK', 40),
  ('bhk', '5', '5 BHK', 50),
  ('bhk', '6', '6 BHK', 60),
  ('bhk', '7', '7 BHK', 70),
  ('bhk', '8', '8 BHK', 80),
  ('bhk', '9', '9 BHK', 90),
  ('bhk', '10', '10 BHK', 100),
  ('property_type', 'flat_apartment', 'Flat / Apartment', 10),
  ('property_type', 'studio_apartment', 'Studio Apartment', 20),
  ('property_type', 'penthouse', 'Penthouse', 30),
  ('property_type', 'bungalow', 'Bungalow', 40),
  ('property_type', 'villa', 'Villa', 50),
  ('property_type', 'independent_house', 'Independent House', 60),
  ('property_type', 'row_house', 'Row House', 70),
  ('property_type', 'residential_plot', 'Residential Plot / Land', 80),
  ('property_type', 'commercial_shop', 'Commercial Shop', 90),
  ('property_type', 'office_space', 'Office Space', 100),
  ('property_type', 'commercial_property', 'Commercial Property', 110),
  ('property_type', 'industrial_property', 'Industrial Property', 120),
  ('property_type', 'warehouse_godown', 'Warehouse / Godown', 130),
  ('property_type', 'agricultural_land', 'Agricultural Land', 140),
  ('property_type', 'other', 'Other', 1000),
  ('property_category', 'private', 'Private', 10),
  ('property_category', 'collector', 'Collector', 20),
  ('property_category', 'sra', 'SRA', 30),
  ('property_category', 'mhada', 'MHADA', 40),
  ('property_category', 'cidco', 'CIDCO', 50),
  ('property_category', 'midc', 'MIDC', 60),
  ('property_category', 'other_government_authority', 'Other Government / Authority', 70),
  ('property_category', 'other', 'Other', 1000),
  ('locality', 'Malad West', 'Malad West', 10),
  ('locality', 'Goregaon East', 'Goregaon East', 20),
  ('locality', 'Andheri West', 'Andheri West', 30),
  ('locality', 'Andheri East', 'Andheri East', 40),
  ('locality', 'Kandivali West', 'Kandivali West', 50),
  ('locality', 'Borivali West', 'Borivali West', 60),
  ('furnishing', 'unfurnished', 'Unfurnished', 10),
  ('furnishing', 'semi_furnished', 'Semi-Furnished', 20),
  ('furnishing', 'fully_furnished', 'Fully Furnished', 30)
ON CONFLICT DO NOTHING;

COMMIT;
