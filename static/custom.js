var dataset;

async function getData() {
  const url = "dataset.json";
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Response status: ${response.status}`);
    }

    dataset = await response.json();
    initTable();
    listCountriesSelect();
    drawtable();
    drawCountry();
  } catch (error) {
    $('#load-error').removeClass('d-none');
    console.error(error.message);
  }
}

getData();

const formatNumber = (value) => value.toLocaleString('en-US');

function findEntry(country, from, to) {
  return dataset[country].find((entry) => entry["from"] == from && entry["to"] == to);
}

function listCountriesSelect() {
  const countries = Object.keys(dataset)
    .map((code) => ({code: code, name: getCountryName(code)}))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const {code, name} of countries) {
    $('#country-select').append($('<option>', {value: code, text: name}));
  }
  // Start with the country that has the most requests in the selected period
  const top = periodRows().sort((a, b) => b.requests - a.requests)[0];
  if (top !== undefined) {
    $('#country-select').val(top.code);
  }
}

// Convert a period ("2025", "2025Q3" or "2024Q13" for Q1 to Q3) to its first and last days
function periodDates(period) {
  const quarterStart = {"1": "0101", "2": "0401", "3": "0701", "4": "1001"};
  const quarterEnd = {"1": "0331", "2": "0630", "3": "0930", "4": "1231"};
  const [year, quarters = "14"] = period.split("Q");
  return [year + quarterStart[quarters[0]], year + quarterEnd[quarters[quarters.length - 1]]];
}

function periodRows() {
  const [from, to] = periodDates($("#data-period").val());
  const rows = [];
  for (const code in dataset) {
    const entry = findEntry(code, from, to);
    if (entry !== undefined) {
      rows.push({code: code, country: getCountryName(code), requests: entry.requests, users: entry.users});
    }
  }
  return rows;
}

// Highest number of requests in the selected period, the full width of a table bar
var maxRequests = 0;

function initTable() {
  $('#dataTable').bootstrapTable({
    search: true,
    searchSelector: '#table-search',
    sortName: 'requests',
    sortOrder: 'desc',
    formatNoMatches: () => 'No data for this selection',
    columns: [
      {
        field: 'country', sortable: true, searchFormatter: false,
        formatter: (value, row) => $('<button type="button" class="btn btn-link country-link">')
          .attr('data-code', row.code).text(value).prop('outerHTML'),
      },
      {
        field: 'requests', sortable: true, searchable: false, align: 'right',
        formatter: (value) => {
          const width = maxRequests > 0 ? value / maxRequests * 100 : 0;
          return `<div class="bar-cell"><div class="bar-track"><div class="bar" style="width: ${width}%"></div></div><span>${formatNumber(value)}</span></div>`;
        },
      },
      {field: 'users', sortable: true, searchable: false, align: 'right', formatter: formatNumber},
    ],
  });
}

function drawtable() {
  const rows = periodRows();
  const sum = (field) => rows.reduce((total, row) => total + row[field], 0);
  maxRequests = Math.max(0, ...rows.map((row) => row.requests));
  $('#stat-requests').text(formatNumber(sum('requests')));
  $('#stat-users').text(formatNumber(sum('users')));
  $('#stat-countries').text(rows.length);
  $('#dataTable').bootstrapTable('load', rows);
}

// Quarter columns of the country table, in display order
const countryQuarters = [
  ["20240101", "20240331"], ["20240401", "20240630"], ["20240701", "20240930"], ["20241001", "20241231"],
  ["20250101", "20250331"], ["20250401", "20250630"], ["20250701", "20250930"], ["20251001", "20251231"],
  ["20260101", "20260331"], ["20260401", "20260630"], ["20260701", "20260930"],
];
// Yearly totals, each spanning its quarter columns
const countryYears = [
  {from: "20240101", to: "20241231", span: 4},
  {from: "20250101", to: "20251231", span: 4},
  {from: "20260101", to: "20261231", span: 3},
];

function drawCountry() {
  $(".temp").remove();
  const country = $("#country-select").find(":selected").val();
  if (country === undefined || dataset[country] === undefined) {
    return;
  }
  const find = (from, to) => findEntry(country, from, to);
  const fmt = (entry, field) => entry === undefined ? "–" : formatNumber(entry[field]);

  const quarters = countryQuarters.map(([from, to]) => find(from, to));
  const years = countryYears.map((year) => find(year.from, year.to));
  const entryq13 = find("20240101", "20240930");
  // Merge 2024 Q1-Q3 into one cell only when the split is incomplete and the combined figure exists
  const merge2024 = entryq13 !== undefined &&
    (quarters[0] === undefined || quarters[1] === undefined || quarters[2] === undefined);

  const tbody = $("#country-table").find('tbody');
  for (const [field, label] of [["requests", "Requests"], ["users", "Users"]]) {
    drawChart($("#chart-" + field), field, quarters, merge2024 ? entryq13 : undefined);

    const quarterRow = $('<tr class="temp">').append($('<th rowspan="2">').text(label));
    if (merge2024) {
      quarterRow.append($('<td colspan="3" class="text-center">').text(fmt(entryq13, field)));
    }
    quarters.forEach((entry, i) => {
      if (!merge2024 || i >= 3) {
        quarterRow.append($('<td class="text-center">').text(fmt(entry, field)));
      }
    });

    const yearRow = $('<tr class="temp year-total">');
    years.forEach((entry, i) => {
      yearRow.append($('<td class="text-center">').attr('colspan', countryYears[i].span).text(entry === undefined ? "–" : "Total " + fmt(entry, field)));
    });

    tbody.append(quarterRow).append(yearRow);
  }
}

// Smallest round number (1, 2, 4 or 5 times a power of ten) above the value, for the chart scale
function roundScale(value) {
  const power = Math.pow(10, Math.floor(Math.log10(Math.max(value, 2))));
  return Math.max(2, [1, 2, 4, 5, 10].find((step) => step * power >= value) * power);
}

// Column chart of one field ("requests" or "users") by quarter.
// combined is the 2024 Q1-Q3 entry when these quarters are only known together: it is
// written as text because a column would not be comparable with single quarters.
function drawChart($chart, field, quarters, combined) {
  $chart.find('.chart-column').each((i, column) => bootstrap.Tooltip.getInstance(column)?.dispose());
  $chart.empty();
  const scale = roundScale(Math.max(0, ...quarters.map((entry) => entry === undefined ? 0 : entry[field])));
  const $plot = $('<div class="chart-plot">');
  for (const share of [1, 0.5, 0]) {
    $plot.append($('<div class="chart-grid">').css('bottom', share * 100 + '%')
      .append($('<span>').text(formatNumber(scale * share))));
  }

  const $columns = $('<div class="chart-columns">');
  if (combined !== undefined) {
    $columns.append($('<div class="chart-combined">')
      .append($('<strong>').text(formatNumber(combined[field])), ' in Q1–Q3'));
  }
  quarters.forEach((entry, i) => {
    if (combined !== undefined && i < 3) {
      return;
    }
    const name = `Q${i % 4 + 1} ${countryQuarters[i][0].slice(0, 4)}`;
    const text = `${name}: ${entry === undefined ? 'no data' : formatNumber(entry[field]) + ' ' + field}`;
    const $column = $('<div class="chart-column" tabindex="0" role="img">').attr('aria-label', text);
    if (entry === undefined) {
      $column.append($('<span class="chart-missing">').text('–'));
    } else {
      $column.append($('<div class="chart-bar">').css('height', entry[field] / scale * 100 + '%'));
    }
    $columns.append($column);
    new bootstrap.Tooltip($column[0], {title: text});
  });

  const $axis = $('<div class="chart-axis" aria-hidden="true">');
  quarters.forEach((entry, i) => $axis.append($('<span>').text('Q' + (i % 4 + 1))));
  for (const year of countryYears) {
    $axis.append($('<span class="chart-year">').css('grid-column', 'span ' + year.span).text(year.from.slice(0, 4)));
  }
  $chart.append($plot.append($columns), $axis);
}

$("#data-period").on('change', function() {
    drawtable();
});

$('#country-select').on('change', function() {
  drawCountry();
});

$('#dataTable').on('click', '.country-link', function() {
  $('#country-select').val($(this).attr('data-code'));
  drawCountry();
  document.getElementById('country').scrollIntoView();
  document.getElementById('country-select').focus({preventScroll: true});
});


var isoCountries = {
    "AFG": "Afghanistan",
    "ALA": "\u00c5land Islands",
    "ALB": "Albania",
    "DZA": "Algeria",
    "ASM": "American Samoa",
    "AND": "Andorra",
    "AGO": "Angola",
    "AIA": "Anguilla",
    "ATA": "Antarctica",
    "ATG": "Antigua and Barbuda",
    "ARG": "Argentina",
    "ARM": "Armenia",
    "ABW": "Aruba",
    "AUS": "Australia",
    "AUT": "Austria",
    "AZE": "Azerbaijan",
    "BHS": "Bahamas",
    "BHR": "Bahrain",
    "BGD": "Bangladesh",
    "BRB": "Barbados",
    "BLR": "Belarus",
    "BEL": "Belgium",
    "BLZ": "Belize",
    "BEN": "Benin",
    "BMU": "Bermuda",
    "BTN": "Bhutan",
    "BOL": "Bolivia, Plurinational State of",
    "BES": "Bonaire, Sint Eustatius and Saba",
    "BIH": "Bosnia and Herzegovina",
    "BWA": "Botswana",
    "BVT": "Bouvet Island",
    "BRA": "Brazil",
    "IOT": "British Indian Ocean Territory",
    "BRN": "Brunei Darussalam",
    "BGR": "Bulgaria",
    "BFA": "Burkina Faso",
    "BDI": "Burundi",
    "KHM": "Cambodia",
    "CMR": "Cameroon",
    "CAN": "Canada",
    "CPV": "Cape Verde",
    "CYM": "Cayman Islands",
    "CAF": "Central African Republic",
    "TCD": "Chad",
    "CHL": "Chile",
    "CHN": "China",
    "CXR": "Christmas Island",
    "CCK": "Cocos (Keeling) Islands",
    "COL": "Colombia",
    "COM": "Comoros",
    "COG": "Congo",
    "COD": "Congo, the Democratic Republic of the",
    "COK": "Cook Islands",
    "CRI": "Costa Rica",
    "CIV": "C\u00f4te d'Ivoire",
    "HRV": "Croatia",
    "CUB": "Cuba",
    "CUW": "Cura\u00e7ao",
    "CYP": "Cyprus",
    "CZE": "Czech Republic",
    "DNK": "Denmark",
    "DJI": "Djibouti",
    "DMA": "Dominica",
    "DOM": "Dominican Republic",
    "ECU": "Ecuador",
    "EGY": "Egypt",
    "SLV": "El Salvador",
    "GNQ": "Equatorial Guinea",
    "ERI": "Eritrea",
    "EST": "Estonia",
    "ETH": "Ethiopia",
    "FLK": "Falkland Islands (Malvinas)",
    "FRO": "Faroe Islands",
    "FJI": "Fiji",
    "FIN": "Finland",
    "FRA": "France",
    "GUF": "French Guiana",
    "PYF": "French Polynesia",
    "ATF": "French Southern Territories",
    "GAB": "Gabon",
    "GMB": "Gambia",
    "GEO": "Georgia",
    "DEU": "Germany",
    "GHA": "Ghana",
    "GIB": "Gibraltar",
    "GRC": "Greece",
    "GRL": "Greenland",
    "GRD": "Grenada",
    "GLP": "Guadeloupe",
    "GUM": "Guam",
    "GTM": "Guatemala",
    "GGY": "Guernsey",
    "GIN": "Guinea",
    "GNB": "Guinea-Bissau",
    "GUY": "Guyana",
    "HTI": "Haiti",
    "HMD": "Heard Island and McDonald Islands",
    "VAT": "Holy See (Vatican City State)",
    "HND": "Honduras",
    "HKG": "Hong Kong",
    "HUN": "Hungary",
    "ISL": "Iceland",
    "IND": "India",
    "IDN": "Indonesia",
    "IRN": "Iran, Islamic Republic of",
    "IRQ": "Iraq",
    "IRL": "Ireland",
    "IMN": "Isle of Man",
    "ISR": "Israel",
    "ITA": "Italy",
    "JAM": "Jamaica",
    "JPN": "Japan",
    "JEY": "Jersey",
    "JOR": "Jordan",
    "KAZ": "Kazakhstan",
    "KEN": "Kenya",
    "KIR": "Kiribati",
    "PRK": "Korea, Democratic People's Republic of",
    "KOR": "Korea, Republic of",
    "KWT": "Kuwait",
    "KGZ": "Kyrgyzstan",
    "LAO": "Lao People's Democratic Republic",
    "LVA": "Latvia",
    "LBN": "Lebanon",
    "LSO": "Lesotho",
    "LBR": "Liberia",
    "LBY": "Libya",
    "LIE": "Liechtenstein",
    "LTU": "Lithuania",
    "LUX": "Luxembourg",
    "MAC": "Macao",
    "MKD": "Macedonia, the former Yugoslav Republic of",
    "MDG": "Madagascar",
    "MWI": "Malawi",
    "MYS": "Malaysia",
    "MDV": "Maldives",
    "MLI": "Mali",
    "MLT": "Malta",
    "MHL": "Marshall Islands",
    "MTQ": "Martinique",
    "MRT": "Mauritania",
    "MUS": "Mauritius",
    "MYT": "Mayotte",
    "MEX": "Mexico",
    "FSM": "Micronesia, Federated States of",
    "MDA": "Moldova, Republic of",
    "MCO": "Monaco",
    "MNG": "Mongolia",
    "MNE": "Montenegro",
    "MSR": "Montserrat",
    "MAR": "Morocco",
    "MOZ": "Mozambique",
    "MMR": "Myanmar",
    "NAM": "Namibia",
    "NRU": "Nauru",
    "NPL": "Nepal",
    "NLD": "Netherlands",
    "NCL": "New Caledonia",
    "NZL": "New Zealand",
    "NIC": "Nicaragua",
    "NER": "Niger",
    "NGA": "Nigeria",
    "NIU": "Niue",
    "NFK": "Norfolk Island",
    "MNP": "Northern Mariana Islands",
    "NOR": "Norway",
    "OMN": "Oman",
    "PAK": "Pakistan",
    "PLW": "Palau",
    "PSE": "Palestinian Territory, Occupied",
    "PAN": "Panama",
    "PNG": "Papua New Guinea",
    "PRY": "Paraguay",
    "PER": "Peru",
    "PHL": "Philippines",
    "PCN": "Pitcairn",
    "POL": "Poland",
    "PRT": "Portugal",
    "PRI": "Puerto Rico",
    "QAT": "Qatar",
    "REU": "R\u00e9union",
    "ROU": "Romania",
    "RUS": "Russian Federation",
    "RWA": "Rwanda",
    "BLM": "Saint Barth\u00e9lemy",
    "SHN": "Saint Helena, Ascension and Tristan da Cunha",
    "KNA": "Saint Kitts and Nevis",
    "LCA": "Saint Lucia",
    "MAF": "Saint Martin (French part)",
    "SPM": "Saint Pierre and Miquelon",
    "VCT": "Saint Vincent and the Grenadines",
    "WSM": "Samoa",
    "SMR": "San Marino",
    "STP": "Sao Tome and Principe",
    "SAU": "Saudi Arabia",
    "SEN": "Senegal",
    "SRB": "Serbia",
    "SYC": "Seychelles",
    "SLE": "Sierra Leone",
    "SGP": "Singapore",
    "SXM": "Sint Maarten (Dutch part)",
    "SVK": "Slovakia",
    "SVN": "Slovenia",
    "SLB": "Solomon Islands",
    "SOM": "Somalia",
    "ZAF": "South Africa",
    "SGS": "South Georgia and the South Sandwich Islands",
    "SSD": "South Sudan",
    "ESP": "Spain",
    "LKA": "Sri Lanka",
    "SDN": "Sudan",
    "SUR": "Suriname",
    "SJM": "Svalbard and Jan Mayen",
    "SWZ": "Swaziland",
    "SWE": "Sweden",
    "CHE": "Switzerland",
    "SYR": "Syrian Arab Republic",
    "TWN": "Taiwan, Province of China",
    "TJK": "Tajikistan",
    "TZA": "Tanzania, United Republic of",
    "THA": "Thailand",
    "TLS": "Timor-Leste",
    "TGO": "Togo",
    "TKL": "Tokelau",
    "TON": "Tonga",
    "TTO": "Trinidad and Tobago",
    "TUN": "Tunisia",
    "TUR": "Turkey",
    "TKM": "Turkmenistan",
    "TCA": "Turks and Caicos Islands",
    "TUV": "Tuvalu",
    "UGA": "Uganda",
    "UKR": "Ukraine",
    "ARE": "United Arab Emirates",
    "GBR": "United Kingdom",
    "USA": "United States",
    "UMI": "United States Minor Outlying Islands",
    "URY": "Uruguay",
    "UZB": "Uzbekistan",
    "VUT": "Vanuatu",
    "VEN": "Venezuela, Bolivarian Republic of",
    "VNM": "Viet Nam",
    "VGB": "Virgin Islands, British",
    "VIR": "Virgin Islands, U.S.",
    "WLF": "Wallis and Futuna",
    "ESH": "Western Sahara",
    "YEM": "Yemen",
    "ZMB": "Zambia",
    "ZWE": "Zimbabwe"
}

function getCountryName (countryCode) {
    if (isoCountries.hasOwnProperty(countryCode)) {
        return isoCountries[countryCode];
    } else {
        return countryCode;
    }
}
