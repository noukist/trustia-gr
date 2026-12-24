-- =============================================================
-- 122_cities_with_all_their_areas.sql: the coverage page counts the new areas
-- =============================================================
-- Needs 065 (the cities of the page "Τι λείπει") and 120.
-- 065 knew the ten areas of Athens and the 29 of Thessaloniki that existed
-- then. Without this, a professional who chose only Χαλάνδρι would not be
-- counted in Athens. The same areas as areasOfPlace() in lib/areas.ts gives
-- for the name of the city; test Γ6 fails when the two differ.
--
-- Safe to run twice. Back: UPDATE the two rows with the lists written in 065.
-- =============================================================
UPDATE private.target_cities SET area_ids = ARRAY[
    'agia-paraskevi', 'agia-varvara', 'agioi-anargyroi', 'agios-dimitrios', 'aigaleo', 'alimos', 'ampelokipoi-athinas', 'argyroupoli',
    'athens-kentro', 'chaidari', 'chalandri', 'cholargos', 'dafni', 'drapetsona', 'ekali', 'elliniko',
    'exarchia', 'filothei', 'galatsi', 'gkyzi', 'glyfada', 'ilion', 'ilioupoli', 'ilisia',
    'irakleio-attikis', 'kaisariani', 'kallithea', 'kamatero', 'keratsini', 'kifisia', 'kolonaki', 'kolonos',
    'korydallos', 'koukaki', 'kypseli', 'lykovrysi', 'marousi', 'melissia', 'metamorfosi', 'moschato',
    'nea-chalkidona', 'nea-erythraia', 'nea-filadelfeia', 'nea-ionia', 'nea-penteli', 'nea-smyrni', 'neo-psychiko', 'neos-kosmos',
    'nikaia', 'pagkrati', 'palaio-faliro', 'papagou', 'patisia', 'pefki', 'penteli', 'perama',
    'peristeri', 'petralona', 'petroupoli', 'piraeus', 'psychiko', 'rentis', 'sepolia', 'tavros',
    'vrilissia', 'vyronas', 'ymittos', 'zografou'
  ] WHERE id = 'athens';

UPDATE private.target_cities SET area_ids = ARRAY[
    'agios-pavlos', 'ampelokipoi', 'analipsi', 'ano-poli', 'asvestochori', 'charilaou', 'chortiatis', 'depo',
    'drymos', 'efkarpia', 'evosmos', 'exochi', 'filyro', 'kalamaria', 'kentro', 'kordelio',
    'liti', 'melissochori', 'menemeni', 'nea-elvetia', 'neapoli', 'neochorouda', 'oraiokastro', 'panorama',
    'pefka', 'pentalofos', 'polixni', 'pylaia', 'saranta-ekklisies', 'stavroupoli', 'sykies', 'toumpa',
    'triandria', 'xirokrini'
  ] WHERE id = 'thessaloniki';
