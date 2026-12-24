// =============================================================
// lib/regions.ts
// =============================================================
// The places a professional can choose and a customer can search.
//
//   Region  Θεσσαλονίκη, Αττική, Καβάλα…    has a page: /plumber/thessaloniki
//   Side    Δυτική Θεσσαλονίκη, Πειραιάς…   one press picks all of it; has a page
//   Δήμος   only a heading over its areas
//   Area    Εύοσμος, Ταγαράδες…             what is saved (professional_areas.area_id)
//
// SOURCES
//   Which municipality a place belongs to: the division of Law 3852/2010
//   ("Kallikratis"). The sides of Athens are its regional units (Βόρειος,
//   Νότιος, Δυτικός, Κεντρικός Τομέας, Πειραιάς, Ανατολική and Δυτική
//   Αττική, Νήσοι). Thessaloniki has no official sides: these follow the
//   way people speak, so two municipalities are split between two sides.
//   Coordinates: GeoNames (geonames.org, CC BY 4.0). Those of
//   neighbourhoods inside a city are set by hand, to about 500 m.
//
// ADDING A PLACE
//   One line here, then `npx tsx tools/area-table.mts` for the copy that the
//   database keeps. NEVER change or remove an id: it is saved on profiles.
//   A name that exists twice must say which one it is ("Ηράκλειο Αττικής"),
//   unless the two are in different regions.
// =============================================================

export interface Area {
  id: string;
  name: string;
  municipalityId: string;
  /** Centre of the place */
  lat: number;
  lng: number;
  /** Other names people use: Ρετζίκι for Πεύκα */
  also: string[];
}

export interface Municipality {
  id: string;
  name: string;
  nameEn: string;
  regionId: string;
  areas: Area[];
}

export interface Side {
  /** Also the address of its pages: /plumber/dytiki-thessaloniki */
  id: string;
  name: string;
  nameEn: string;
  /** Part of the city itself. "Θεσσαλονίκη" means these sides, not the villages of Λαγκαδάς */
  inCity: boolean;
  also: string[];
  municipalities: Municipality[];
}

export interface Region {
  /** Also the address of its city pages: /plumber/kavala */
  id: string;
  name: string;
  nameEn: string;
  /** Only the two big cities have sides */
  sides: Side[];
  /** All municipalities, those of the sides too */
  municipalities: Municipality[];
}

// ── Short ways to write the list below ───────────────────────
type AreaLine = [id: string, name: string, lat: number, lng: number, ...also: string[]];
const CITY = true, AROUND = false;

const dimos = (id: string, name: string, nameEn: string, areas: AreaLine[]): Municipality => ({
  id, name, nameEn, regionId: "",
  areas: areas.map(([areaId, areaName, lat, lng, ...also]) => ({ id: areaId, name: areaName, municipalityId: id, lat, lng, also })),
});
const side = (id: string, name: string, nameEn: string, inCity: boolean, also: string[], municipalities: Municipality[]): Side =>
  ({ id, name, nameEn, inCity, also, municipalities });
/** A region made of sides, or of municipalities only */
const region = (id: string, name: string, nameEn: string, parts: Side[] | Municipality[]): Region => {
  const sides = parts.filter((p): p is Side => "municipalities" in p);
  const municipalities = parts.flatMap((p) => ("municipalities" in p ? p.municipalities : [p])).map((m) => ({ ...m, regionId: id }));
  return { id, name, nameEn, sides, municipalities };
};

export const REGIONS: Region[] = [
  region("thessaloniki", "Θεσσαλονίκη", "Thessaloniki", [
    side("kentriki-thessaloniki", "Κεντρική Θεσσαλονίκη", "Central Thessaloniki", CITY, [], [
      dimos("thessaloniki-center", "Δήμος Θεσσαλονίκης", "Thessaloniki", [
        ["kentro", "Κέντρο", 40.636, 22.942],
        ["ano-poli", "Άνω Πόλη", 40.644, 22.953],
        ["xirokrini", "Ξηροκρήνη", 40.648, 22.93],
        ["saranta-ekklisies", "Σαράντα Εκκλησιές", 40.631, 22.964, "40 Εκκλησιές"],
        ["triandria", "Τριανδρία", 40.622, 22.97],
        ["toumpa", "Τούμπα", 40.613, 22.976],
        ["analipsi", "Ανάληψη", 40.607, 22.956],
        ["depo", "Ντεπώ", 40.594, 22.96],
        ["charilaou", "Χαριλάου", 40.601, 22.972],
        ["nea-elvetia", "Νέα Ελβετία", 40.608, 22.978],
      ]),
    ]),
    side("dytiki-thessaloniki", "Δυτική Θεσσαλονίκη", "West Thessaloniki", CITY, ["Δυτικά Θεσσαλονίκης"], [
      dimos("ampelokipoi-menemeni", "Δήμος Αμπελοκήπων-Μενεμένης", "Ampelokipoi-Menemeni", [
        ["ampelokipoi", "Αμπελόκηποι", 40.654, 22.922],
        ["menemeni", "Μενεμένη", 40.658, 22.897],
      ]),
      dimos("evosmos-kordelio", "Δήμος Κορδελιού-Ευόσμου", "Kordelio-Evosmos", [
        ["evosmos", "Εύοσμος", 40.671, 22.908],
        ["kordelio", "Κορδελιό", 40.673, 22.889, "Ελευθέριο-Κορδελιό"],
      ]),
      dimos("pavlou-mela", "Δήμος Παύλου Μελά", "Pavlos Melas", [
        ["stavroupoli", "Σταυρούπολη", 40.669, 22.938],
        ["polixni", "Πολίχνη", 40.667, 22.949],
        ["efkarpia", "Ευκαρπία", 40.688, 22.953],
      ]),
      dimos("neapoli-sykies", "Δήμος Νεάπολης-Συκεών", "Neapoli-Sykies", [
        ["neapoli", "Νεάπολη", 40.653, 22.942],
        ["sykies", "Συκιές", 40.649, 22.951],
        ["agios-pavlos", "Άγιος Παύλος", 40.641, 22.96],
      ]),
    ]),
    side("voreia-thessaloniki", "Βόρεια Θεσσαλονίκη", "North Thessaloniki", CITY, ["Βόρεια Θεσσαλονίκης"], [
      dimos("neapoli-sykies-north", "Δήμος Νεάπολης-Συκεών", "Neapoli-Sykies", [
        ["pefka", "Πεύκα (Ρετζίκι)", 40.66, 22.992, "Πεύκα", "Ρετζίκι"],
      ]),
      dimos("pylaia-chortiatis-north", "Δήμος Πυλαίας-Χορτιάτη", "Pylaia-Chortiatis", [
        ["asvestochori", "Ασβεστοχώρι", 40.641, 23.025],
        ["exochi", "Εξοχή", 40.63, 23.043],
        ["filyro", "Φίλυρο", 40.692, 23.005],
        ["chortiatis", "Χορτιάτης", 40.61, 23.102],
      ]),
      dimos("oraiokastro", "Δήμος Ωραιοκάστρου", "Oraiokastro", [
        ["oraiokastro", "Ωραιόκαστρο", 40.731, 22.917],
        ["pentalofos", "Πεντάλοφος", 40.743, 22.853],
        ["neochorouda", "Νεοχωρούδα", 40.738, 22.876],
        ["liti", "Λητή", 40.745, 22.98],
        ["drymos", "Δρυμός", 40.781, 22.959],
        ["melissochori", "Μελισσοχώρι", 40.768, 22.929],
      ]),
    ]),
    side("anatoliki-thessaloniki", "Ανατολική Θεσσαλονίκη", "East Thessaloniki", CITY, ["Ανατολικά Θεσσαλονίκης"], [
      dimos("kalamaria", "Δήμος Καλαμαριάς", "Kalamaria", [
        ["kalamaria", "Καλαμαριά", 40.583, 22.95],
      ]),
      dimos("pylaia-chortiatis", "Δήμος Πυλαίας-Χορτιάτη", "Pylaia-Chortiatis", [
        ["pylaia", "Πυλαία", 40.599, 22.986],
        ["panorama", "Πανόραμα", 40.586, 23.031],
      ]),
    ]),
    side("thermi-choria", "Θέρμη και χωριά", "Thermi and villages", AROUND, [], [
      dimos("thermis", "Δήμος Θέρμης", "Thermi", [
        ["thermi", "Θέρμη", 40.547, 23.019],
        ["mikra", "Μίκρα", 40.535, 22.99],
        ["nea-raidestos", "Νέα Ραιδεστός", 40.524, 23.054, "Ραιδεστός"],
        ["neo-rysio", "Νέο Ρύσιο", 40.496, 22.988, "Ρύσιο"],
        ["tagarades", "Ταγαράδες", 40.489, 23.022],
        ["trilofo", "Τρίλοφος", 40.469, 22.972],
        ["plagiari", "Πλαγιάρι", 40.473, 22.958],
        ["kardia", "Καρδία", 40.469, 22.994],
        ["kato-scholari", "Κάτω Σχολάρι", 40.429, 23.03, "Σχολάρι"],
        ["vasilika", "Βασιλικά", 40.48, 23.137],
        ["agia-paraskevi-thermis", "Αγία Παρασκευή", 40.481, 23.049],
        ["souroti", "Σουρωτή", 40.473, 23.092],
        ["agios-antonios", "Άγιος Αντώνιος", 40.437, 23.093],
        ["lakkia", "Λακκιά", 40.515, 23.109],
        ["livadi", "Λιβάδι", 40.523, 23.222],
        ["peristera", "Περιστερά", 40.549, 23.165],
      ]),
    ]),
    side("thermaikos", "Θερμαϊκός", "Thermaikos coast", AROUND, [], [
      dimos("thermaikos-dimos", "Δήμος Θερμαϊκού", "Thermaikos", [
        ["peraia", "Περαία", 40.499, 22.926],
        ["nei-epivates", "Νέοι Επιβάτες", 40.499, 22.912],
        ["agia-triada", "Αγία Τριάδα", 40.5, 22.874],
        ["nea-michaniona", "Νέα Μηχανιώνα", 40.464, 22.862, "Μηχανιώνα"],
        ["nea-kerasia", "Νέα Κερασιά", 40.475, 22.869],
        ["angelochori", "Αγγελοχώρι", 40.497, 22.834],
        ["epanomi", "Επανομή", 40.426, 22.928],
        ["mesimeri", "Μεσημέρι", 40.413, 23.008],
      ]),
    ]),
    side("delta-chalkidona", "Δέλτα και Χαλκηδόνα", "Delta and Chalkidona", AROUND, [], [
      dimos("delta", "Δήμος Δέλτα", "Delta", [
        ["sindos", "Σίνδος", 40.67, 22.805],
        ["kalochori", "Καλοχώρι", 40.642, 22.857],
        ["diavata", "Διαβατά", 40.687, 22.858],
        ["nea-magnisia", "Νέα Μαγνησία", 40.688, 22.846],
        ["chalastra", "Χαλάστρα", 40.626, 22.733],
        ["anatoliko", "Ανατολικό", 40.662, 22.712],
        ["kymina", "Κύμινα", 40.614, 22.693],
        ["nea-malgara", "Νέα Μάλγαρα", 40.61, 22.682],
      ]),
      dimos("chalkidona", "Δήμος Χαλκηδόνος", "Chalkidona", [
        ["agios-athanasios", "Άγιος Αθανάσιος", 40.716, 22.728],
        ["anchialos", "Αγχίαλος", 40.715, 22.78],
        ["gefyra", "Γέφυρα", 40.733, 22.694],
        ["nea-mesimvria", "Νέα Μεσημβρία", 40.752, 22.769],
        ["vathylakkos", "Βαθύλακκος", 40.769, 22.709],
        ["chalkidona", "Χαλκηδόνα", 40.732, 22.6],
        ["adendro", "Άδενδρο", 40.671, 22.605],
        ["koufalia", "Κουφάλια", 40.778, 22.572],
        ["prochoma", "Πρόχωμα", 40.798, 22.667],
      ]),
    ]),
    side("lagkadas-volvi", "Λαγκαδάς και Βόλβη", "Lagkadas and Volvi", AROUND, [], [
      dimos("lagkadas", "Δήμος Λαγκαδά", "Lagkadas", [
        ["lagkadas", "Λαγκαδάς", 40.75, 23.067],
        ["lagyna", "Λαγυνά", 40.724, 23.004],
        ["kavallari", "Καβαλλάρι", 40.715, 23.046],
        ["perivolaki", "Περιβολάκι", 40.744, 23.036],
        ["kolchiko", "Κολχικό", 40.757, 23.134],
        ["chrysavgi", "Χρυσαυγή", 40.765, 23.081],
        ["assiros", "Άσσηρος", 40.821, 23.031],
        ["sochos", "Σοχός", 40.818, 23.355],
        ["agios-vasileios", "Άγιος Βασίλειος", 40.664, 23.114],
        ["gerakarou", "Γερακαρού", 40.627, 23.216],
        ["zagkliveri", "Ζαγκλιβέρι", 40.571, 23.289],
      ]),
      dimos("volvi", "Δήμος Βόλβης", "Volvi", [
        ["profitis", "Προφήτης", 40.688, 23.277],
        ["nea-apollonia", "Νέα Απολλωνία", 40.626, 23.441],
        ["nea-madytos", "Νέα Μάδυτος", 40.623, 23.561],
        ["stavros", "Σταυρός", 40.665, 23.7],
        ["asprovalta", "Ασπροβάλτα", 40.73, 23.712],
        ["nea-vrasna", "Νέα Βρασνά", 40.706, 23.698],
      ]),
    ]),
  ]),
  region("attiki", "Αττική", "Attica", [
    side("kentriki-athina", "Κεντρική Αθήνα", "Central Athens", CITY, [], [
      dimos("athens-center", "Δήμος Αθηναίων", "Athens", [
        ["athens-kentro", "Κέντρο Αθήνας", 37.979, 23.729],
        ["kolonaki", "Κολωνάκι", 37.978, 23.742],
        ["exarchia", "Εξάρχεια", 37.986, 23.735],
        ["pagkrati", "Παγκράτι", 37.968, 23.751],
        ["koukaki", "Κουκάκι", 37.964, 23.724],
        ["neos-kosmos", "Νέος Κόσμος", 37.957, 23.729],
        ["petralona", "Πετράλωνα", 37.967, 23.709],
        ["kolonos", "Κολωνός", 37.996, 23.712],
        ["sepolia", "Σεπόλια", 38.003, 23.714],
        ["kypseli", "Κυψέλη", 38.003, 23.738],
        ["patisia", "Πατήσια", 38.018, 23.735],
        ["gkyzi", "Γκύζη", 37.991, 23.746],
        ["ampelokipoi-athinas", "Αμπελόκηποι", 37.987, 23.758],
        ["ilisia", "Ιλίσια", 37.977, 23.757],
      ]),
      dimos("zografou", "Δήμος Ζωγράφου", "Zografou", [
        ["zografou", "Ζωγράφου", 37.976, 23.769],
      ]),
      dimos("vyronas", "Δήμος Βύρωνα", "Vyronas", [
        ["vyronas", "Βύρωνας", 37.961, 23.753],
      ]),
      dimos("kaisariani", "Δήμος Καισαριανής", "Kaisariani", [
        ["kaisariani", "Καισαριανή", 37.963, 23.765],
      ]),
      dimos("dafni-ymittos", "Δήμος Δάφνης-Υμηττού", "Dafni-Ymittos", [
        ["dafni", "Δάφνη", 37.95, 23.734],
        ["ymittos", "Υμηττός", 37.953, 23.749],
      ]),
      dimos("ilioupoli", "Δήμος Ηλιούπολης", "Ilioupoli", [
        ["ilioupoli", "Ηλιούπολη", 37.931, 23.768],
      ]),
      dimos("galatsi", "Δήμος Γαλατσίου", "Galatsi", [
        ["galatsi", "Γαλάτσι", 38.017, 23.75],
      ]),
      dimos("filadelfeia-chalkidona", "Δήμος Νέας Φιλαδέλφειας-Νέας Χαλκηδόνας", "Nea Filadelfeia-Nea Chalkidona", [
        ["nea-filadelfeia", "Νέα Φιλαδέλφεια", 38.035, 23.738],
        ["nea-chalkidona", "Νέα Χαλκηδόνα", 38.027, 23.731],
      ]),
    ]),
    side("voreia-proastia", "Βόρεια προάστια", "Northern suburbs of Athens", CITY, ["Βόρεια Αθήνα", "Βόρεια προάστια Αθήνας"], [
      dimos("marousi", "Δήμος Αμαρουσίου", "Marousi", [
        ["marousi", "Μαρούσι", 38.056, 23.808, "Αμαρούσιο"],
      ]),
      dimos("chalandri", "Δήμος Χαλανδρίου", "Chalandri", [
        ["chalandri", "Χαλάνδρι", 38.024, 23.801],
      ]),
      dimos("agia-paraskevi", "Δήμος Αγίας Παρασκευής", "Agia Paraskevi", [
        ["agia-paraskevi", "Αγία Παρασκευή", 38.017, 23.833],
      ]),
      dimos("kifisia", "Δήμος Κηφισιάς", "Kifisia", [
        ["kifisia", "Κηφισιά", 38.074, 23.811],
        ["nea-erythraia", "Νέα Ερυθραία", 38.093, 23.822],
        ["ekali", "Εκάλη", 38.11, 23.835],
      ]),
      dimos("vrilissia", "Δήμος Βριλησσίων", "Vrilissia", [
        ["vrilissia", "Βριλήσσια", 38.034, 23.83],
      ]),
      dimos("penteli", "Δήμος Πεντέλης", "Penteli", [
        ["melissia", "Μελίσσια", 38.05, 23.833],
        ["penteli", "Πεντέλη", 38.05, 23.867],
        ["nea-penteli", "Νέα Πεντέλη", 38.061, 23.859],
      ]),
      dimos("papagou-cholargos", "Δήμος Παπάγου-Χολαργού", "Papagou-Cholargos", [
        ["cholargos", "Χολαργός", 38.0, 23.8],
        ["papagou", "Παπάγου", 37.986, 23.793],
      ]),
      dimos("filothei-psychiko", "Δήμος Φιλοθέης-Ψυχικού", "Filothei-Psychiko", [
        ["psychiko", "Ψυχικό", 38.013, 23.772],
        ["neo-psychiko", "Νέο Ψυχικό", 38.006, 23.784],
        ["filothei", "Φιλοθέη", 38.025, 23.783],
      ]),
      dimos("nea-ionia", "Δήμος Νέας Ιωνίας", "Nea Ionia", [
        ["nea-ionia", "Νέα Ιωνία", 38.036, 23.757],
      ]),
      dimos("irakleio-attikis", "Δήμος Ηρακλείου Αττικής", "Irakleio (Attica)", [
        ["irakleio-attikis", "Ηράκλειο Αττικής", 38.053, 23.765, "Νέο Ηράκλειο"],
      ]),
      dimos("metamorfosi", "Δήμος Μεταμόρφωσης", "Metamorfosi", [
        ["metamorfosi", "Μεταμόρφωση", 38.066, 23.764],
      ]),
      dimos("lykovrysi-pefki", "Δήμος Λυκόβρυσης-Πεύκης", "Lykovrysi-Pefki", [
        ["lykovrysi", "Λυκόβρυση", 38.069, 23.782],
        ["pefki", "Πεύκη", 38.06, 23.793],
      ]),
    ]),
    side("dytika-proastia", "Δυτικά προάστια", "Western suburbs of Athens", CITY, ["Δυτική Αθήνα", "Δυτικά προάστια Αθήνας"], [
      dimos("peristeri", "Δήμος Περιστερίου", "Peristeri", [
        ["peristeri", "Περιστέρι", 38.015, 23.692],
      ]),
      dimos("aigaleo", "Δήμος Αιγάλεω", "Aigaleo", [
        ["aigaleo", "Αιγάλεω", 37.983, 23.683],
      ]),
      dimos("chaidari", "Δήμος Χαϊδαρίου", "Chaidari", [
        ["chaidari", "Χαϊδάρι", 38.011, 23.666],
      ]),
      dimos("agia-varvara", "Δήμος Αγίας Βαρβάρας", "Agia Varvara", [
        ["agia-varvara", "Αγία Βαρβάρα", 37.989, 23.66],
      ]),
      dimos("petroupoli", "Δήμος Πετρούπολης", "Petroupoli", [
        ["petroupoli", "Πετρούπολη", 38.042, 23.685],
      ]),
      dimos("ilion", "Δήμος Ιλίου", "Ilion", [
        ["ilion", "Ίλιον", 38.033, 23.7, "Νέα Λιόσια"],
      ]),
      dimos("agioi-anargyroi-kamatero", "Δήμος Αγίων Αναργύρων-Καματερού", "Agioi Anargyroi-Kamatero", [
        ["agioi-anargyroi", "Άγιοι Ανάργυροι", 38.03, 23.724],
        ["kamatero", "Καματερό", 38.056, 23.705],
      ]),
    ]),
    side("notia-proastia", "Νότια προάστια", "Southern suburbs of Athens", CITY, ["Νότια Αθήνα", "Νότια προάστια Αθήνας"], [
      dimos("kallithea", "Δήμος Καλλιθέας", "Kallithea", [
        ["kallithea", "Καλλιθέα", 37.95, 23.7],
      ]),
      dimos("moschato-tavros", "Δήμος Μοσχάτου-Ταύρου", "Moschato-Tavros", [
        ["moschato", "Μοσχάτο", 37.948, 23.679],
        ["tavros", "Ταύρος", 37.971, 23.69],
      ]),
      dimos("nea-smyrni", "Δήμος Νέας Σμύρνης", "Nea Smyrni", [
        ["nea-smyrni", "Νέα Σμύρνη", 37.945, 23.714],
      ]),
      dimos("palaio-faliro", "Δήμος Παλαιού Φαλήρου", "Palaio Faliro", [
        ["palaio-faliro", "Παλαιό Φάληρο", 37.928, 23.701, "Φάληρο"],
      ]),
      dimos("agios-dimitrios", "Δήμος Αγίου Δημητρίου", "Agios Dimitrios", [
        ["agios-dimitrios", "Άγιος Δημήτριος", 37.933, 23.733, "Μπραχάμι"],
      ]),
      dimos("alimos", "Δήμος Αλίμου", "Alimos", [
        ["alimos", "Άλιμος", 37.91, 23.724, "Καλαμάκι"],
      ]),
      dimos("elliniko-argyroupoli", "Δήμος Ελληνικού-Αργυρούπολης", "Elliniko-Argyroupoli", [
        ["argyroupoli", "Αργυρούπολη", 37.906, 23.75],
        ["elliniko", "Ελληνικό", 37.89, 23.744],
      ]),
      dimos("glyfada", "Δήμος Γλυφάδας", "Glyfada", [
        ["glyfada", "Γλυφάδα", 37.863, 23.758],
      ]),
    ]),
    side("peiraias-gyro", "Πειραιάς και γύρω", "Piraeus and around", CITY, [], [
      dimos("piraeus", "Δήμος Πειραιά", "Piraeus", [
        ["piraeus", "Πειραιάς", 37.942, 23.646],
      ]),
      dimos("nikaia-rentis", "Δήμος Νίκαιας-Αγίου Ιωάννη Ρέντη", "Nikaia-Agios Ioannis Rentis", [
        ["nikaia", "Νίκαια", 37.967, 23.65, "Κοκκινιά"],
        ["rentis", "Ρέντης", 37.965, 23.665, "Άγιος Ιωάννης Ρέντης"],
      ]),
      dimos("korydallos", "Δήμος Κορυδαλλού", "Korydallos", [
        ["korydallos", "Κορυδαλλός", 37.985, 23.647],
      ]),
      dimos("keratsini-drapetsona", "Δήμος Κερατσινίου-Δραπετσώνας", "Keratsini-Drapetsona", [
        ["keratsini", "Κερατσίνι", 37.962, 23.62],
        ["drapetsona", "Δραπετσώνα", 37.95, 23.623],
      ]),
      dimos("perama", "Δήμος Περάματος", "Perama", [
        ["perama", "Πέραμα", 37.968, 23.572],
      ]),
    ]),
    side("anatoliki-attiki", "Ανατολική Αττική", "East Attica", AROUND, [], [
      dimos("pallini", "Δήμος Παλλήνης", "Pallini", [
        ["pallini", "Παλλήνη", 38.005, 23.883],
        ["gerakas", "Γέρακας", 38.023, 23.858],
        ["anthousa", "Ανθούσα", 38.025, 23.876],
      ]),
      dimos("paiania", "Δήμος Παιανίας", "Paiania", [
        ["paiania", "Παιανία", 37.955, 23.854],
        ["glyka-nera", "Γλυκά Νερά", 37.992, 23.848],
      ]),
      dimos("spata-artemida", "Δήμος Σπάτων-Αρτέμιδος", "Spata-Artemida", [
        ["spata", "Σπάτα", 37.962, 23.915],
        ["artemida", "Αρτέμιδα (Λούτσα)", 37.967, 23.997, "Αρτέμιδα", "Λούτσα"],
      ]),
      dimos("kropia", "Δήμος Κρωπίας", "Kropia", [
        ["koropi", "Κορωπί", 37.899, 23.872],
      ]),
      dimos("markopoulo", "Δήμος Μαρκοπούλου Μεσογαίας", "Markopoulo Mesogaias", [
        ["markopoulo", "Μαρκόπουλο", 37.883, 23.933],
        ["porto-rafti", "Πόρτο Ράφτη", 37.891, 24.003],
      ]),
      dimos("vari-voula-vouliagmeni", "Δήμος Βάρης-Βούλας-Βουλιαγμένης", "Vari-Voula-Vouliagmeni", [
        ["voula", "Βούλα", 37.842, 23.777],
        ["vouliagmeni", "Βουλιαγμένη", 37.814, 23.779],
        ["vari", "Βάρη", 37.833, 23.803],
        ["varkiza", "Βάρκιζα", 37.818, 23.805],
      ]),
      dimos("saronikos", "Δήμος Σαρωνικού", "Saronikos", [
        ["kalyvia", "Καλύβια", 37.839, 23.925],
        ["lagonisi", "Λαγονήσι", 37.785, 23.895],
        ["saronida", "Σαρωνίδα", 37.748, 23.911],
        ["anavyssos", "Ανάβυσσος", 37.734, 23.944],
        ["palaia-fokaia", "Παλαιά Φώκαια", 37.72, 23.948],
      ]),
      dimos("lavreotiki", "Δήμος Λαυρεωτικής", "Lavreotiki", [
        ["keratea", "Κερατέα", 37.806, 23.977],
        ["lavrio", "Λαύριο", 37.714, 24.056],
      ]),
      dimos("rafina-pikermi", "Δήμος Ραφήνας-Πικερμίου", "Rafina-Pikermi", [
        ["rafina", "Ραφήνα", 38.018, 24.006],
        ["pikermi", "Πικέρμι", 38.002, 23.941],
      ]),
      dimos("marathonas", "Δήμος Μαραθώνος", "Marathonas", [
        ["nea-makri", "Νέα Μάκρη", 38.087, 23.976],
        ["marathonas", "Μαραθώνας", 38.153, 23.963],
      ]),
      dimos("dionysos", "Δήμος Διονύσου", "Dionysos", [
        ["dionysos", "Διόνυσος", 38.105, 23.879],
        ["agios-stefanos", "Άγιος Στέφανος", 38.147, 23.856],
        ["anoixi", "Άνοιξη", 38.133, 23.859],
        ["drosia", "Δροσιά", 38.12, 23.864],
        ["stamata", "Σταμάτα", 38.125, 23.88],
        ["kryoneri", "Κρυονέρι", 38.137, 23.831],
        ["rodopoli", "Ροδόπολη", 38.117, 23.876],
      ]),
      dimos("acharnes", "Δήμος Αχαρνών", "Acharnes", [
        ["acharnes", "Αχαρνές (Μενίδι)", 38.083, 23.733, "Αχαρνές", "Μενίδι"],
        ["thrakomakedones", "Θρακομακεδόνες", 38.13, 23.758],
        ["varympompi", "Βαρυμπόμπη", 38.127, 23.787],
      ]),
      dimos("oropos", "Δήμος Ωρωπού", "Oropos", [
        ["oropos", "Ωρωπός", 38.303, 23.755],
        ["kapandriti", "Καπανδρίτι", 38.216, 23.879],
        ["kalamos", "Κάλαμος", 38.284, 23.863],
        ["avlonas", "Αυλώνας", 38.251, 23.696],
        ["afidnes", "Αφίδνες", 38.203, 23.84],
      ]),
    ]),
    side("dytiki-attiki", "Δυτική Αττική", "West Attica", AROUND, [], [
      dimos("fyli", "Δήμος Φυλής", "Fyli", [
        ["ano-liosia", "Άνω Λιόσια", 38.083, 23.7],
        ["zefyri", "Ζεφύρι", 38.066, 23.717],
        ["fyli", "Φυλή", 38.102, 23.669],
      ]),
      dimos("aspropyrgos", "Δήμος Ασπροπύργου", "Aspropyrgos", [
        ["aspropyrgos", "Ασπρόπυργος", 38.061, 23.59],
      ]),
      dimos("elefsina", "Δήμος Ελευσίνας", "Elefsina", [
        ["elefsina", "Ελευσίνα", 38.041, 23.543],
        ["magoula", "Μαγούλα", 38.08, 23.521],
      ]),
      dimos("mandra-eidyllia", "Δήμος Μάνδρας-Ειδυλλίας", "Mandra-Eidyllia", [
        ["mandra", "Μάνδρα", 38.067, 23.5],
        ["vilia", "Βίλια", 38.167, 23.337],
      ]),
      dimos("megara", "Δήμος Μεγαρέων", "Megara", [
        ["megara", "Μέγαρα", 37.995, 23.343],
        ["nea-peramos", "Νέα Πέραμος", 38.006, 23.423],
      ]),
    ]),
    side("nisia-argosaronikou", "Νησιά Αργοσαρωνικού", "Saronic islands", AROUND, [], [
      dimos("salamina", "Δήμος Σαλαμίνας", "Salamina", [
        ["salamina", "Σαλαμίνα", 37.964, 23.496],
      ]),
      dimos("aigina", "Δήμος Αίγινας", "Aegina", [
        ["aigina", "Αίγινα", 37.747, 23.427],
      ]),
      dimos("agkistri", "Δήμος Αγκιστρίου", "Agkistri", [
        ["agkistri", "Αγκίστρι", 37.71, 23.347],
      ]),
      dimos("poros", "Δήμος Πόρου", "Poros", [
        ["poros", "Πόρος", 37.5, 23.455],
      ]),
      dimos("troizinia-methana", "Δήμος Τροιζηνίας-Μεθάνων", "Troizinia-Methana", [
        ["galatas", "Γαλατάς", 37.497, 23.449],
        ["methana", "Μέθανα", 37.581, 23.386],
      ]),
      dimos("ydra", "Δήμος Ύδρας", "Hydra", [
        ["ydra", "Ύδρα", 37.35, 23.466],
      ]),
      dimos("spetses", "Δήμος Σπετσών", "Spetses", [
        ["spetses", "Σπέτσες", 37.263, 23.16],
      ]),
      dimos("kythira", "Δήμος Κυθήρων", "Kythira", [
        ["kythira", "Κύθηρα", 36.149, 22.999],
      ]),
    ]),
  ]),
  region("patra", "Πάτρα", "Patras", [
    dimos("patra-center", "Δήμος Πατρέων", "Patras", [["patra-kentro", "Κέντρο Πάτρας", 38.244, 21.734]]),
  ]),
  region("irakleio", "Ηράκλειο", "Heraklion", [
    dimos("irakleio-center", "Δήμος Ηρακλείου", "Heraklion", [["irakleio-kentro", "Κέντρο Ηρακλείου", 35.339, 25.144]]),
  ]),
  region("larisa", "Λάρισα", "Larissa", [
    dimos("larisa-center", "Δήμος Λαρισαίων", "Larissa", [["larisa-kentro", "Κέντρο Λάρισας", 39.637, 22.418]]),
  ]),
  region("volos", "Βόλος", "Volos", [
    dimos("volos-center", "Δήμος Βόλου", "Volos", [["volos-kentro", "Κέντρο Βόλου", 39.361, 22.942]]),
  ]),
  region("kavala", "Καβάλα", "Kavala", [
    dimos("kavala-center", "Δήμος Καβάλας", "Kavala", [
      ["kavala-kentro", "Κέντρο Καβάλας", 40.937, 24.412],
      ["kalamitsa", "Καλαμίτσα", 40.927, 24.385],
      ["nea-karvali", "Νέα Καρβάλη", 40.962, 24.512],
      ["krinides", "Κρηνίδες", 41.015, 24.3],
    ]),
    dimos("pangaio", "Δήμος Παγγαίου", "Pangaio", [["eleftheroupoli", "Ελευθερούπολη", 40.916, 24.255]]),
    dimos("nestos", "Δήμος Νέστου", "Nestos", [["chrysoupoli", "Χρυσούπολη", 40.988, 24.703]]),
  ]),
];

/** The areas of a region or a side */
export const areasIn = (part: { municipalities: Municipality[] }): Area[] => part.municipalities.flatMap((m) => m.areas);
