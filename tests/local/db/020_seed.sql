-- Starting data of the copy: the real lists of the site and made-up people.
-- Every address ends in @trustia.test, which cannot exist on the internet.
INSERT INTO roles (name) VALUES ('admin') ON CONFLICT DO NOTHING;
INSERT INTO platform_settings (key, value) VALUES
 ('auto_activate_without_payment','true'),('payment_alert_days','3'),('auto_deactivate_enabled','true'),('auto_deactivate_days','7'),
 ('response_deadline_hours','48'),('max_categories_per_professional','3'),('second_category_discount','30'),('max_portfolio_photos','20'),
 ('max_review_photos','5'),('max_invitation_links_month','30'),('vacation_max_days','40'),('grace_period_days','7'),('founding_member_limit','50'),
 ('maintenance_mode','false'),('maintenance_message','"Θα επιστρέψουμε σύντομα!"')
ON CONFLICT (key) DO NOTHING;

INSERT INTO categories (id, name_el, name_en, icon, emoji, tier, sort_order) VALUES
  -- LIGHT SERVICES (6)
  ('house-cleaning',    'Καθαρισμός Σπιτιού',       'House Cleaning',          'Sparkles',    '🧹', 'light', 1),
  ('office-cleaning',   'Καθαρισμός Γραφείων',       'Office Cleaning',         'Building2',   '🏢', 'light', 2),
  ('ironing',           'Σιδέρωμα',                  'Ironing',                 'Shirt',       '👔', 'light', 3),
  ('gardening',         'Κηπουρική',                  'Gardening',               'Flower2',     '🌿', 'light', 4),
  ('pet-sitting',       'Φύλαξη Κατοικιδίων',        'Pet Sitting',             'Dog',         '🐕', 'light', 5),
  ('small-moving',      'Μικρομεταφορές',             'Small Moving',            'Package',     '📦', 'light', 6),

  -- TRADES & BEAUTY (29)
  ('plumber',           'Υδραυλικός',                 'Plumber',                 'Wrench',       '🔧', 'trades', 10),
  ('electrician',       'Ηλεκτρολόγος',               'Electrician',             'Zap',          '⚡', 'trades', 11),
  ('painter',           'Ελαιοχρωματιστής',           'Painter',                 'Paintbrush',   '🎨', 'trades', 12),
  ('handyman',          'Γενικές Επισκευές',          'Handyman',                'Hammer',       '🛠️', 'trades', 13),
  ('hvac',              'Ψυκτικός / Κλιματισμός',     'HVAC / AC',               'Snowflake',    '❄️', 'trades', 14),
  ('locksmith',         'Κλειδαράς',                  'Locksmith',               'KeyRound',     '🔑', 'trades', 15),
  ('moving',            'Μετακομίσεις',               'Moving',                  'Truck',        '🚚', 'trades', 16),
  ('pest-control',      'Απεντομώσεις',               'Pest Control',            'Bug',          '🐜', 'trades', 17),
  ('furniture-assembly','Συναρμολόγηση Επίπλων',      'Furniture Assembly',      'Armchair',     '🪑', 'trades', 18),
  ('appliance-repair',  'Επισκευή Συσκευών',          'Appliance Repair',        'Plug',         '🔌', 'trades', 19),
  ('windows-frames',    'Κουφώματα / Αλουμίνια',      'Windows / Frames',        'SquareStack',  '🪟', 'trades', 20),
  ('awnings',           'Τέντες / Πέργκολες',         'Awnings / Pergolas',      'Umbrella',     '⛱️', 'trades', 21),
  ('security-doors',    'Πόρτες Ασφαλείας',           'Security Doors',          'DoorOpen',     '🚪', 'trades', 22),
  ('drainage',          'Αποχέτευση / Αποφράξεις',    'Drainage',                'Droplets',     '🚰', 'trades', 23),
  ('drywall',           'Γυψοσανίδες',                'Drywall',                 'LayoutGrid',   '📐', 'trades', 24),
  ('flooring',          'Πατώματα / Δάπεδα',          'Flooring',                'Layers',       '🪵', 'trades', 25),
  ('tiles-marble',      'Πλακάκια / Μάρμαρα',         'Tiles / Marble',          'Grid3x3',      '🧱', 'trades', 26),
  ('plastering',        'Σοβατίσματα',                'Plastering',              'HardHat',      '🏗️', 'trades', 27),
  ('carpentry',         'Ξυλουργικές',                'Carpentry',               'Axe',          '🪚', 'trades', 28),
  ('railings',          'Κάγκελα / Μεταλλουργεία',    'Railings / Metalwork',    'Fence',        '⚙️', 'trades', 29),
  ('heating',           'Θέρμανση / Φυσικό Αέριο',    'Heating / Natural Gas',   'Flame',        '🔥', 'trades', 30),
  ('wallpaper',         'Ταπετσαρίες',                'Wallpaper',               'Image',        '🖼️', 'trades', 31),
  ('glass-glazing',     'Τζάμια / Υαλοπίνακες',       'Glass / Glazing',         'GlassWater',   '🪞', 'trades', 32),
  ('alarms-cctv',       'Συναγερμοί / Κάμερες',       'Alarms / CCTV',           'Camera',       '📹', 'trades', 33),
  ('shutters',          'Ρολά',                       'Shutters',                'PanelTopClose', '🪟', 'trades', 34),
  ('nail-tech',         'Τεχνίτρια Νυχιών',           'Nail Technician',         'Hand',         '💅', 'trades', 35),
  ('makeup-artist',     'Μακιγιέρ',                   'Makeup Artist',           'Palette',      '💄', 'trades', 36),
  ('hairdresser',       'Κομμωτής κατ'' οίκον',       'Hairdresser (Home Visit)','Scissors',     '✂️', 'trades', 37),
  ('lash-brow',         'Βλεφαρίδες / Φρύδια',        'Lash / Brow Specialist',  'Eye',          '👁️', 'trades', 38),

  -- SPECIALISTS (14)
  ('renovation',        'Ανακαίνιση',                 'Renovation',              'Home',          '🏠', 'specialists', 50),
  ('architect',         'Αρχιτέκτονας',               'Architect',               'Ruler',         '📐', 'specialists', 51),
  ('civil-engineer',    'Πολιτικός Μηχανικός',        'Civil Engineer',          'HardHat',       '🏗️', 'specialists', 52),
  ('interior-designer', 'Διακοσμητής',                'Interior Designer',       'Palette',       '🎨', 'specialists', 53),
  ('solar-panels',      'Φωτοβολταϊκά',               'Solar Panels',            'Sun',           '☀️', 'specialists', 54),
  ('smart-home',        'Smart Home',                 'Smart Home',              'Smartphone',    '📱', 'specialists', 55),
  ('kitchen-bath',      'Κουζίνα / Μπάνιο',           'Kitchen / Bath Design',   'UtensilsCrossed','🍳', 'specialists', 56),
  ('insulation',        'Μονώσεις',                   'Insulation',              'Thermometer',   '🧊', 'specialists', 57),
  ('structural',        'Δομικές Εργασίες',           'Structural Work',         'Building',      '🧱', 'specialists', 58),
  ('fireplaces',        'Τζάκια',                     'Fireplaces',              'Flame',         '🔥', 'specialists', 59),
  ('elevators',         'Ανελκυστήρες',               'Elevators',               'ArrowUpDown',   '🛗', 'specialists', 60),
  ('pools',             'Πισίνες',                    'Swimming Pools',          'Waves',         '🏊', 'specialists', 61),
  ('fencing',           'Περιφράξεις',                'Fencing',                 'Fence',         '🔒', 'specialists', 62),
  ('excavation',        'Εκσκαφές',                   'Excavation',              'Shovel',        '⛏️', 'specialists', 63)
ON CONFLICT (id) DO UPDATE SET
  name_el = EXCLUDED.name_el,
  name_en = EXCLUDED.name_en,
  icon = EXCLUDED.icon,
  emoji = EXCLUDED.emoji,
  tier = EXCLUDED.tier,
  sort_order = EXCLUDED.sort_order;
INSERT INTO categories (id, name_el, name_en, icon, emoji, tier, sort_order) VALUES
  ('babysitting', 'Φύλαξη Παιδιών', 'Babysitting', 'Baby', '👶', 'light', 7),
  ('elderly-care', 'Φροντίδα Ηλικιωμένων', 'Elderly Care', 'HeartHandshake', '🤝', 'light', 8),
  ('tutoring', 'Ιδιαίτερα Μαθήματα', 'Tutoring', 'GraduationCap', '🎓', 'light', 9)
ON CONFLICT (id) DO NOTHING;

INSERT INTO platform_features (feature_key, name, description, enabled, allowed_plans, settings) VALUES
  ('vacation_mode', 'Vacation Mode', 'Professionals can pause their profile temporarily', true,
   '["annual"]'::jsonb, '{"max_days_per_year": 40}'::jsonb),
  ('business_page', 'Business Page', 'Premium profile with cover photo, team, portfolio', true,
   '["annual"]'::jsonb, '{}'::jsonb),
  ('review_invitations', 'Review Invitation Links', 'Generate links for existing clients to leave reviews', true,
   '["monthly", "semi", "annual"]'::jsonb, '{"max_per_month": 30}'::jsonb),
  ('portfolio_gallery', 'Portfolio Gallery', 'Upload portfolio photos with before/after', true,
   '["monthly", "semi", "annual"]'::jsonb, '{"max_photos": 20}'::jsonb),
  ('provoli_plus', 'Προβολή Plus', 'Boosted visibility in search results', true,
   '["monthly", "semi", "annual"]'::jsonb, '{"monthly_cost": 10}'::jsonb),
  ('custom_url', 'Custom URL Slug', 'Choose a custom business page URL', true,
   '["annual"]'::jsonb, '{}'::jsonb)
ON CONFLICT (feature_key) DO NOTHING;
