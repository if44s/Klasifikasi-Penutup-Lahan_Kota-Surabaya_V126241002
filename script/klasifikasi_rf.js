// =============================================================================
// 0. PARAMETER UTAMA 
// =============================================================================
var PROJECT = 'projects/pemograman-spasial2/assets/';

var START_DATE = '2025-01-01';
var END_DATE   = '2025-10-30';
var MAX_CLOUD  = 50;      // batas CLOUDY_PIXEL_PERCENTAGE (metadata scene)
var CLEAR_THRESHOLD = 0.65; // ambang Cloud Score+ (0.50 - 0.65)
var SCALE = 20;           // resolusi kerja (m)
var EXPORT_CRS = 'EPSG:32749'; // UTM zone 49S (Surabaya)
var SEED = 42;
var EXPORT_FOLDER = 'Earth Engine';

// Skema kelas (4 kelas). ID harus sama dengan atribut ID_Kelas pada sampel.
var kelas = [
  {id: 1, name: 'Vegetasi',        color: '#1E8C1E'},
  {id: 2, name: 'Lahan Terbangun', color: '#e80707'},
  {id: 3, name: 'Badan Air',       color: '#0000FF'},
  {id: 4, name: 'Lahan Terbuka',   color: '#a65f04'}
];

var id_kelas   = kelas.map(function(c) { return c.id; });
var nama_kelas = kelas.map(function(c) { return c.name; });
var warna      = kelas.map(function(c) { return c.color; });
var minId = id_kelas[0];
var maxId = id_kelas[id_kelas.length - 1];


// =============================================================================
// 1. DEFINISI AREA KAJIAN & MEMUAT DATA SAMPEL
// =============================================================================
var aoi = ee.FeatureCollection(PROJECT + 'admin_surabaya');
var sampel_latih    = ee.FeatureCollection(PROJECT + 'sampel_latih_surabaya');
var sampel_validasi = ee.FeatureCollection(PROJECT + 'sampel_validasi_surabaya');

Map.centerObject(aoi, 11);
Map.addLayer(aoi.style({color: 'red', fillColor: '00000000', width: 2}), {}, 'AOI Surabaya');

// Pemeriksaan sampel
print('Jumlah sampel latih per kelas:', sampel_latih.aggregate_histogram('ID_Kelas'));
print('Jumlah sampel validasi per kelas:', sampel_validasi.aggregate_histogram('ID_Kelas'));
print('ID kelas (latih):',
  sampel_latih.distinct(['ID_Kelas', 'KelasTupla']).sort('ID_Kelas').aggregate_array('ID_Kelas'));
print('Nama kelas (latih):',
  sampel_latih.distinct(['ID_Kelas', 'KelasTupla']).sort('ID_Kelas').aggregate_array('KelasTupla'));


// =============================================================================
// 2. PEMANGGILAN & PRA-PEMROSESAN CITRA SENTINEL-2
//    (Cloud Score+ masking + komposit median)
// =============================================================================
var opticalBands = ['B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B8A', 'B11', 'B12'];

var s2_col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(aoi)
  .filterDate(START_DATE, END_DATE)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', MAX_CLOUD));

print('Jumlah citra tersedia:', s2_col.size());

// Cloud Score+
var csPlus = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var QA_BAND = 'cs_cdf';

var s2_masked = s2_col
  .linkCollection(csPlus, [QA_BAND])
  .map(function(img) {
    var clear = img.select(QA_BAND).gte(CLEAR_THRESHOLD);
    return img.select(opticalBands)
      .divide(10000)                       // skala reflektansi 0-1 (hanya sekali)
      .updateMask(clear)
      .copyProperties(img, ['system:time_start']);
  });

// Komposit median
// Catatan: komposit TIDAK di-clip ke AOI agar sampel yang berada tepat di batas/luar AOI tetap terbaca.
// Pemotongan ke AOI dilakukan saat tampil, klasifikasi, dan ekspor.
var s2 = s2_masked.median();

var vizRGB = {min: 0, max: 0.3, bands: ['B4', 'B3', 'B2']};
Map.addLayer(s2.clip(aoi), vizRGB, 'Komposit Median Sentinel-2 (RGB)');
print('Band komposit:', s2.bandNames());



// ---- DIAGNOSTIK: pastikan sampel & citra saling bertampalan -------------------
print('[DIAG] Jumlah scene S2 setelah filter:', s2_col.size());
print('[DIAG] Sampel latih total:', sampel_latih.size());
print('[DIAG] Sampel latih dalam AOI:', sampel_latih.filterBounds(aoi).size());
print('[DIAG] Sampel validasi total:', sampel_validasi.size());
print('[DIAG] Sampel validasi dalam AOI:', sampel_validasi.filterBounds(aoi).size());
print('[DIAG] Sampel latih pertama:', sampel_latih.first());
print('[DIAG] Nilai komposit di sampel pertama:',
  s2.reduceRegion({
    reducer: ee.Reducer.first(),
    geometry: sampel_latih.first().geometry(),
    scale: SCALE
  }));

// =============================================================================
// 3. VISUALISASI SEBARAN SAMPEL
// =============================================================================
var colorDict = ee.Dictionary(
  kelas.reduce(function(acc, c) {
    acc[c.id.toString()] = c.color;
    return acc;
  }, {})
);

var styleSampel = function(fc) {
  return fc.map(function(f) {
    var key = f.getNumber('ID_Kelas').int().format('%d');
    var c = colorDict.getString(key);
    return f.set('style', {color: c, fillColor: c, pointSize: 5, width: 1.2});
  }).style({styleProperty: 'style'});
};

Map.addLayer(styleSampel(sampel_latih), {}, 'Sampel Latih', false);
Map.addLayer(styleSampel(sampel_validasi), {}, 'Sampel Validasi', false);


// =============================================================================
// 4. PEMERIKSAAN KETERPISAHAN SPEKTRAL (scatter plot)
// =============================================================================
var spektralSampel = s2.sampleRegions({
  collection: sampel_latih,
  properties: ['ID_Kelas', 'KelasTupla'],
  scale: SCALE,
  tileScale: 4
});

var scatter = function(xBand, yBand, judul, xTitle, yTitle) {
  return ui.Chart.feature.groups({
    features: spektralSampel,
    xProperty: xBand,
    yProperty: yBand,
    seriesProperty: 'KelasTupla'
  }).setChartType('ScatterChart').setOptions({
    title: judul,
    hAxis: {title: xTitle},
    vAxis: {title: yTitle},
    pointSize: 3,
    dataOpacity: 0.6
  });
};

print(scatter('B4', 'B8', 'Sebar Red vs NIR', 'Red (B4)', 'NIR (B8)'));
print(scatter('B5', 'B11', 'Sebar Red Edge 1 vs SWIR 1', 'RE1 (B5)', 'SWIR1 (B11)'));
print(scatter('B8', 'B12', 'Sebar NIR vs SWIR 2', 'NIR (B8)', 'SWIR2 (B12)'));


// =============================================================================
// 5. FEATURE ENGINEERING
// =============================================================================

// ---- 5.1 Fitur topografi -----------------------------------------------------
var elev = ee.Image('NASA/NASADEM_HGT/001').select('elevation');
var slope  = ee.Terrain.slope(elev);
var aspect = ee.Terrain.aspect(elev);

var landform = ee.Image('CSP/ERGo/1_0/Global/ALOS_landforms')
  .select('constant')
  .rename('landform');

var topo = elev
  .addBands(slope)
  .addBands(aspect)
  .addBands(landform)
  .toFloat();

Map.addLayer(elev,   {min: 0, max: 50, palette: ['blue', 'green', 'yellow', 'brown']}, 'Elevation', false);
Map.addLayer(slope,  {min: 0, max: 30}, 'Slope', false);
Map.addLayer(aspect, {min: 0, max: 360}, 'Aspect', false);

// ---- 5.2 Indeks spektral (library Awesome Spectral Indices) ------------------
var spectral = require('users/dmlmont/spectral:spectral');

var param = {
  N:   s2.select('B8'),
  R:   s2.select('B4'),
  RE1: s2.select('B5'),
  S1:  s2.select('B11'),
  G:   s2.select('B3'),
  S2:  s2.select('B12')
};

var spectral_index = spectral.computeIndex(
  s2,
  ['NDVI', 'NDREI', 'DBSI', 'MBI', 'BLFEI', 'MNDWI'],
  param
);
print('Indeks spektral:', spectral_index.bandNames());

Map.addLayer(spectral_index.select('NDVI'),
  {min: -1, max: 1, palette: ['blue', 'white', 'green']}, 'NDVI', false);

// ---- 5.3 Gabungkan semua prediktor -------------------------------------------
var final_predictor = spectral_index
  .addBands(topo)
  .toFloat();

var predictorNames = final_predictor.bandNames();
print('Daftar prediktor:', predictorNames);


// =============================================================================
// 6. PENGAMBILAN SAMPEL & PEMBAGIAN DATA LATIH / UJI (untuk tuning)
//    Data validasi TIDAK dipakai di tahap ini (dipakai khusus uji akurasi akhir).
// =============================================================================
var random_col  = sampel_latih.randomColumn('random', SEED);
var titik_latih = random_col.filter(ee.Filter.lt('random', 0.7));   // 70%
var titik_tes   = random_col.filter(ee.Filter.gte('random', 0.7));  // 30%

var training = final_predictor.sampleRegions({
  collection: titik_latih,
  properties: ['ID_Kelas'],
  scale: SCALE,
  tileScale: 16
});

var test = final_predictor.sampleRegions({
  collection: titik_tes,
  properties: ['ID_Kelas'],
  scale: SCALE,
  tileScale: 16
});

// Seluruh sampel latih (untuk model final)
var training_all = final_predictor.sampleRegions({
  collection: sampel_latih,
  properties: ['ID_Kelas'],
  scale: SCALE,
  tileScale: 16
});

print('Jumlah piksel latih (70%):', training.size());
print('Jumlah piksel uji tuning (30%):', test.size());


// =============================================================================
// 7. HYPERPARAMETER TUNING RANDOM FOREST (GRID SEARCH)
// =============================================================================
var numTreesList  = ee.List.sequence(100, 500, 100);
var variablesplit = ee.List.sequence(2, 10, 2);   // maks = jumlah prediktor (10)

var accuracies = numTreesList.map(function(numTrees) {
  return variablesplit.map(function(vps) {

    var classifier = ee.Classifier.smileRandomForest({
      numberOfTrees: numTrees,
      variablesPerSplit: vps,
      seed: SEED
    }).train({
      features: training,
      classProperty: 'ID_Kelas',
      inputProperties: predictorNames
    });

    var accuracy = test
      .classify(classifier)
      .errorMatrix('ID_Kelas', 'classification')
      .accuracy();

    return ee.Feature(null, {
      accuracy: accuracy,
      numberOfTrees: numTrees,
      variableSplit: vps
    });
  });
}).flatten();

var accuraciesFC = ee.FeatureCollection(accuracies);
print('Hasil Grid Search:', accuraciesFC);

print(ui.Chart.feature.groups({
  features: accuraciesFC,
  xProperty: 'numberOfTrees',
  yProperty: 'accuracy',
  seriesProperty: 'variableSplit'
}).setOptions({
  title: 'Tuning: Akurasi vs Jumlah Pohon',
  vAxis: {title: 'Overall Accuracy'},
  hAxis: {title: 'Jumlah Pohon (numberOfTrees)'},
  lineWidth: 2, pointSize: 4
}));

print(ui.Chart.feature.groups({
  features: accuraciesFC,
  xProperty: 'variableSplit',
  yProperty: 'accuracy',
  seriesProperty: 'numberOfTrees'
}).setOptions({
  title: 'Tuning: Akurasi vs Variables per Split',
  vAxis: {title: 'Overall Accuracy'},
  hAxis: {title: 'Variables per Split'},
  lineWidth: 2, pointSize: 4
}));

// Kombinasi terbaik
var bestCombo = accuraciesFC.sort('accuracy', false).first();
print('Kombinasi Parameter Terbaik:', bestCombo);

var bestNumTrees = bestCombo.getNumber('numberOfTrees');
var bestVarSplit = bestCombo.getNumber('variableSplit');


// =============================================================================
// 8. MODEL FINAL & KLASIFIKASI
// =============================================================================
var model_rf_final = ee.Classifier.smileRandomForest({
  numberOfTrees: bestNumTrees,
  variablesPerSplit: bestVarSplit,
  seed: SEED
}).train({
  features: training_all,          // semua sampel latih
  classProperty: 'ID_Kelas',
  inputProperties: predictorNames
});

var klasifikasi_final = final_predictor
  .classify(model_rf_final)
  .clip(aoi)
  .toByte();

var visParams = {min: minId, max: maxId, palette: warna};
Map.addLayer(klasifikasi_final, visParams, 'Peta Klasifikasi Final LULC Surabaya 2025');

// Legenda
var makeColorBox = function(hexColor) {
  return ui.Label('', {
    backgroundColor: hexColor,
    padding: '8px',
    margin: '0 6px 2px 0',
    border: '1px solid rgba(0,0,0,0.25)'
  });
};

var legend = ui.Panel({
  style: {position: 'bottom-right', padding: '8px 12px',
          backgroundColor: 'white', border: '1px solid #bbb'}
});
legend.add(ui.Label('Kelas Penutup Lahan', {
  fontWeight: 'bold', fontSize: '11px', margin: '0 0 6px 0'
}));
for (var li = 0; li < kelas.length; li++) {
  legend.add(ui.Panel({
    widgets: [
      makeColorBox(warna[li]),
      ui.Label(nama_kelas[li], {fontSize: '10px', margin: '2px 0'})
    ],
    layout: ui.Panel.Layout.Flow('horizontal')
  }));
}
Map.add(legend);


// =============================================================================
// 9. EVALUASI AKURASI TEMATIK (DATA VALIDASI INDEPENDEN)
// =============================================================================
var sampled = klasifikasi_final.rename('klas').sampleRegions({
  collection: sampel_validasi,
  properties: ['ID_Kelas'],
  scale: SCALE,
  tileScale: 4
});

var order = ee.List(id_kelas);

var confMatrix = sampled.errorMatrix({
  actual: 'ID_Kelas',
  predicted: 'klas',
  order: order
});

print('===== UJI AKURASI TEMATIK (sampel_validasi_surabaya) =====');
print('Confusion Matrix:', confMatrix);
print('Matriks (baris = sebenarnya, kolom = prediksi):', confMatrix.array());
print('Overall Accuracy:', confMatrix.accuracy());
print('Kappa Coefficient:', confMatrix.kappa());
print("Producer's Accuracy:", confMatrix.producersAccuracy());
print("User's Accuracy:", confMatrix.consumersAccuracy());

// ---- F1-score & tabel ringkasan ----------------------------------------------
var oa    = confMatrix.accuracy();
var kappa = confMatrix.kappa();
var pa = confMatrix.producersAccuracy().toList().flatten();
var ua = confMatrix.consumersAccuracy().toList().flatten();

var barisKelas = order.map(function(id) {
  var idx   = ee.Number(id).subtract(1);
  var paVal = ee.Number(pa.get(idx)).multiply(100);
  var uaVal = ee.Number(ua.get(idx)).multiply(100);
  var jml   = paVal.add(uaVal);

  var f1Val = ee.Algorithms.If(
    jml.gt(0),
    ee.Number(2).multiply(paVal).multiply(uaVal).divide(jml),
    0
  );

  return ee.Feature(null, {
    'Indikator_atau_Kelas': ee.List(nama_kelas).get(idx),
    'ID_Kelas': id,
    'Producer_Accuracy_Persen': paVal,
    'User_Accuracy_Persen': uaVal,
    'F1_Score_Persen': f1Val
  });
});

var barisTotal = ee.List([
  ee.Feature(null, {
    'Indikator_atau_Kelas': 'OVERALL ACCURACY',
    'Producer_Accuracy_Persen': oa.multiply(100)
  }),
  ee.Feature(null, {
    'Indikator_atau_Kelas': 'KAPPA COEFFICIENT',
    'Producer_Accuracy_Persen': kappa   // skala asli (0-1), bukan persen
  })
]);

var tabelAkurasi = ee.FeatureCollection(barisKelas.cat(barisTotal));
print('Tabel Ringkasan Akurasi:', tabelAkurasi);


// =============================================================================
// 10. FEATURE IMPORTANCE
// =============================================================================
var explain = model_rf_final.explain();
var featureImportance = ee.Dictionary(explain.get('importance'));

var importanceFC = ee.FeatureCollection(
  featureImportance.keys().map(function(key) {
    return ee.Feature(null, {
      band_name: key,
      importance: featureImportance.get(key)
    });
  })
);

var importanceCollection = importanceFC.sort('importance', false);
print('Kontribusi relatif prediktor:', importanceCollection);

print(ui.Chart.feature.byFeature({
  features: importanceCollection,
  xProperty: 'band_name',
  yProperties: ['importance']
}).setOptions({
  title: 'Feature Importance',
  hAxis: {title: 'Importance'},
  vAxis: {title: 'Prediktor'},
  legend: {position: 'none'}
}).setChartType('BarChart'));


// =============================================================================
// 11. LUAS AREA TIAP KELAS (HEKTAR)
// =============================================================================
var class_areas = ee.Image.pixelArea()
  .divide(10000)
  .addBands(klasifikasi_final.rename('klas'))
  .reduceRegion({
    reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'DN'}),
    geometry: aoi.geometry(),
    scale: SCALE,
    maxPixels: 1e13,
    tileScale: 4
  }).get('groups');

var areaTable = ee.FeatureCollection(
  ee.List(class_areas).map(function(item) {
    var dict = ee.Dictionary(item);
    var id = ee.Number(dict.get('DN')).int();
    return ee.Feature(null, {
      'ID_Kelas': id,
      'Nama_Kelas': ee.List(nama_kelas).get(id.subtract(1)),
      'Luas_ha': ee.Number(dict.get('sum'))
    });
  })
);
print('Tabel Luas Penutup Lahan (ha):', areaTable);


// =============================================================================
// 12. EKSPOR (jalankan lewat tab Tasks)
// =============================================================================

// Komposit Sentinel-2
Export.image.toDrive({
  image: s2.clip(aoi).toFloat(),
  description: 'Sentinel2_Median_2025_Surabaya_20m',
  folder: EXPORT_FOLDER,
  region: aoi.geometry(),
  scale: SCALE,
  crs: EXPORT_CRS,
  fileFormat: 'GeoTIFF',
  formatOptions: {cloudOptimized: true},
  maxPixels: 1e13
});

// Peta klasifikasi
Export.image.toDrive({
  image: klasifikasi_final,
  description: 'Klasifikasi_Surabaya_S2_2025',
  folder: EXPORT_FOLDER,
  region: aoi.geometry(),
  scale: SCALE,
  crs: EXPORT_CRS,
  fileFormat: 'GeoTIFF',
  formatOptions: {cloudOptimized: true},
  maxPixels: 1e13
});

// Tabel akurasi
Export.table.toDrive({
  collection: tabelAkurasi,
  description: 'Ringkasan_Akurasi_Surabaya_2025',
  folder: EXPORT_FOLDER,
  fileFormat: 'CSV',
  selectors: ['Indikator_atau_Kelas', 'ID_Kelas', 'Producer_Accuracy_Persen',
              'User_Accuracy_Persen', 'F1_Score_Persen']
});

// Tabel luas
Export.table.toDrive({
  collection: areaTable,
  description: 'Luas_LULC_Surabaya_Hektar',
  folder: EXPORT_FOLDER,
  fileFormat: 'CSV',
  selectors: ['ID_Kelas', 'Nama_Kelas', 'Luas_ha']
});

// Simpan model RF sebagai asset
Export.classifier.toAsset({
  classifier: model_rf_final,
  description: 'RF_Model_Surabaya_2025',
  assetId: PROJECT + 'RF_Model_Surabaya_2025'
});
