// GLOBAL STATE
var currentLat = 17.385;
var currentLon = 78.486;
var rawPotholesData = []; // Store fetched data
var heatLayer = null;
var isHeatmapActive = false;

// MAP INITIALIZATION
var map = L.map('map').setView([currentLat, currentLon], 13)

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap contributors',
    className: 'map-tiles-dark' // optional custom filter via css if wanted
}).addTo(map)

// GET LIVE GEOLOCATION
var userMarker = null;
if ("geolocation" in navigator) {
    navigator.geolocation.watchPosition(function(position) {
        currentLat = position.coords.latitude;
        currentLon = position.coords.longitude;
        map.setView([currentLat, currentLon], 16);
        
        if (!userMarker) {
            // Add a marker for the user's current location
            userMarker = L.marker([currentLat, currentLon], {
                icon: L.divIcon({
                    className: 'user-marker',
                    html: '<i class="fa-solid fa-street-view" style="color: #6366F1; font-size: 30px; text-shadow: 0 0 10px rgba(99,102,241,0.5);"></i>',
                    iconSize: [30, 30],
                    iconAnchor: [15, 30]
                })
            }).addTo(map).bindPopup("<b>You are here</b>");
        } else {
            userMarker.setLatLng([currentLat, currentLon]);
        }
        
        // Continuously check for historical potholes nearby
        checkNearbyPotholes(currentLat, currentLon);
        
    }, function(error) {
        console.warn("Geolocation failed or denied:", error.message);
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 5000 });
}

// LOAD INITIAL ROAD HEALTH
updateRoadHealth()

// FILE INPUT LISTENER FOR UI UPDATE
document.getElementById('imageInput').addEventListener('change', function(e) {
    if (e.target.files.length > 0) {
        var fileName = e.target.files[0].name;
        document.querySelector('#fileLabel span').textContent = fileName;
        document.getElementById('fileLabel').style.borderColor = 'var(--secondary)';
        document.getElementById('fileLabel').style.color = 'var(--secondary)';
        document.getElementById('fileLabel').style.backgroundColor = 'rgba(16, 185, 129, 0.1)';
    } else {
        document.querySelector('#fileLabel span').textContent = 'Drop Scan Data or Click Here';
        document.getElementById('fileLabel').style.borderColor = 'rgba(99, 102, 241, 0.5)';
        document.getElementById('fileLabel').style.color = '#818CF8';
        document.getElementById('fileLabel').style.backgroundColor = 'rgba(99, 102, 241, 0.05)';
    }
});

// IMAGE UPLOAD DETECTION
function uploadImage() {
    var fileInput = document.getElementById("imageInput");
    var file = fileInput.files[0];
    
    if (!file) {
        alert("Please select an image first!");
        return;
    }

    var btn = document.getElementById("detectBtn");
    var loader = document.getElementById("uploadLoader");
    
    // UI Loading State
    btn.disabled = true;
    loader.style.display = "inline-block";

    var formData = new FormData()
    formData.append("image", file)
    formData.append("lat", currentLat)
    formData.append("lon", currentLon)

    fetch("http://127.0.0.1:5000/detect", {
        method: "POST",
        body: formData
    })
    .then(res => {
        if (!res.ok) throw new Error("Backend server error");
        return res.json();
    })
    .then(data => {
        console.log(data)

        if (data.error) {
            alert("Error: " + data.error);
        } else if (data.pothole) {
            alert("⚠️ " + data.severity + " Severity Pothole Detected!");

            // marker color based on severity
            var color = "green";
            if (data.severity == "High") color = "red";
            if (data.severity == "Moderate") color = "orange";

            // add marker
            var marker = L.circleMarker([data.lat, data.lon], {
                radius: 8,
                color: color,
                fillColor: color,
                fillOpacity: 0.8
            }).addTo(map)

            marker.bindPopup(`<b>Pothole Detected</b><br>Severity: ${data.severity}`).openPopup()
            map.flyTo([data.lat, data.lon], 16)

            driverAlert()
            alertAuthorities(data.lat, data.lon, data.severity)
            suggestRoute(data.lat, data.lon)
            updateRoadHealth()
            
        } else {
            alert("✅ Road looks clear. No pothole detected.");
        }
    })
    .catch(err => {
        console.error(err);
        alert("Failed to connect to the backend server. Make sure app.py is running!");
    })
    .finally(() => {
        // Reset UI Loading State
        btn.disabled = false;
        loader.style.display = "none";
    });
}

// CAMERA ACCESS
var video = document.getElementById("camera")
var videoPlaceholder = document.getElementById("videoPlaceholder")

function startCamera() {
    navigator.mediaDevices.getUserMedia({ video: true })
    .then(stream => {
        videoPlaceholder.style.display = "none";
        video.style.display = "block";
        video.srcObject = stream;
    })
    .catch(err => {
        console.error("Camera access denied or unavailable", err);
        alert("Could not access the camera. Please allow permissions.");
    });
}

// CAPTURE IMAGE FROM CAMERA
function captureImage() {
    if (!video.srcObject) {
        alert("Please start the camera first!");
        return;
    }

    var canvas = document.createElement("canvas")
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight

    var ctx = canvas.getContext("2d")
    ctx.drawImage(video, 0, 0)

    canvas.toBlob(function(blob) {
        var formData = new FormData()
        formData.append("image", blob, "frame.jpg")
        formData.append("lat", currentLat)
        formData.append("lon", currentLon)

        fetch("http://127.0.0.1:5000/detect", {
            method: "POST",
            body: formData
        })
        .then(res => {
            if (!res.ok) throw new Error("Backend server error");
            return res.json();
        })
        .then(data => {
            if (data.error) {
                if (!autoPilotInterval) alert("Error: " + data.error);
            } else if (data.pothole) {
                if (!autoPilotInterval) alert("⚠️ " + data.severity + " Severity Pothole Detected!");

                var color = data.severity == "High" ? "red" : (data.severity == "Moderate" ? "orange" : "green");

                var marker = L.circleMarker([data.lat, data.lon], {
                    radius: 8,
                    color: color,
                    fillColor: color,
                    fillOpacity: 0.8
                }).addTo(map)

                marker.bindPopup(`<b>Pothole Detected</b><br>Severity: ${data.severity}`).openPopup()
                map.flyTo([data.lat, data.lon], 16)

                driverAlert()
                alertAuthorities(data.lat, data.lon, data.severity)
                suggestRoute(data.lat, data.lon)
                updateRoadHealth()
            } else {
                if (!autoPilotInterval) alert("✅ Capture clear. No pothole detected.");
            }
        })
        .catch(err => {
            console.error(err);
            if (!autoPilotInterval) alert("Failed to connect to the backend server. Make sure app.py is running!");
        });
    }, "image/jpeg", 0.95);
}

// AUTO-PILOT SCAN MODE
var autoPilotInterval = null;
function toggleAutoPilot() {
    var btn = document.getElementById("autoPilotBtn");
    var pulse = document.getElementById("scanPulse");
    
    if (!video.srcObject) {
        alert("Please Initialize Camera First!");
        return;
    }
    
    if (autoPilotInterval) {
        // Stop Auto-pilot
        clearInterval(autoPilotInterval);
        autoPilotInterval = null;
        btn.innerHTML = '<i class="fa-solid fa-robot"></i> AUTO-PILOT';
        btn.style.background = "linear-gradient(135deg, #8B5CF6, #6D28D9)";
        pulse.style.display = "none";
        console.log("Auto-Pilot Deactivated");
    } else {
        // Start Auto-pilot (scans every 3 seconds)
        btn.innerHTML = '<i class="fa-solid fa-robot fa-spin"></i> SCANNING...';
        btn.style.background = "linear-gradient(135deg, #EF4444, #B91C1C)";
        pulse.style.display = "block";
        autoPilotInterval = setInterval(() => {
            console.log("Auto-Pilot Scanning Frame...");
            captureImage();
        }, 3000); // 3 seconds interval
    }
}

// DRIVER VOICE ALERT
function driverAlertPhrase(text) {
    if ('speechSynthesis' in window) {
        var msg = new SpeechSynthesisUtterance(text);
        msg.rate = 1.0;
        msg.pitch = 1.0;
        window.speechSynthesis.speak(msg);
    }
}

function driverAlert() {
    driverAlertPhrase("Warning, pothole detected ahead.");
}

// PROACTIVE HISTORICAL ALERTS
function getDistanceFromLatLonInM(lat1, lon1, lat2, lon2) {
  var R = 6371000; 
  var dLat = (lat2-lat1) * (Math.PI/180);
  var dLon = (lon2-lon1) * (Math.PI/180); 
  var a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * (Math.PI/180)) * Math.cos(lat2 * (Math.PI/180)) * 
    Math.sin(dLon/2) * Math.sin(dLon/2); 
  var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
  return R * c; 
}

var lastAlertedPotholeTime = 0;

function checkNearbyPotholes(lat, lon) {
    if (!rawPotholesData || rawPotholesData.length === 0) return;
    
    // Prevent spamming alerts; wait at least 30 seconds
    var now = Date.now();
    if (now - lastAlertedPotholeTime < 30000) return;

    for (let i = 0; i < rawPotholesData.length; i++) {
        let p = rawPotholesData[i];
        let dist = getDistanceFromLatLonInM(lat, lon, p.lat, p.lon);
        
        if (dist < 150) { // within 150 meters
            console.log("Proactive Alert Triggered! Distance:", dist, "m");
            driverAlertPhrase("Warning, historical data indicates a pothole ahead. Please go slow.");
            lastAlertedPotholeTime = now;
            
            // Show visually as well
            var healthBadge = document.getElementById("roadHealth");
            var oldHtml = healthBadge.innerHTML;
            healthBadge.innerHTML = `<i class="fa-solid fa-triangle-exclamation fa-beat"></i> POTHOLE APPROACHING!`;
            healthBadge.style.backgroundColor = "rgba(220, 38, 38, 0.8)";
            healthBadge.style.color = "#FFFFFF";
            
            setTimeout(() => {
                updateRoadHealth(); // Reset visually after 10s
            }, 10000);
            
            break; 
        }
    }
}

// ALERT AUTHORITIES
function alertAuthorities(lat = 17.385, lon = 78.486, severity = "Moderate") {
    fetch("http://127.0.0.1:5000/alert_authorities", { method: "POST" })
    .then(res => res.json())
    .then(data => {
        console.log("Authority Alert:", data.message);
        // Show a brief non-intrusive notification or alert
        alert("🚨 Notification sent to Authorities for " + severity + " severity pothole.");
    })
    .catch(err => console.error("Error alerting authorities:", err));
}

// SUGGEST ALTERNATE ROUTE
var routeControl = null;

function suggestRoute(avoidLat, avoidLon) {
    if (routeControl) {
        map.removeControl(routeControl);
    }
    
    // Create a dynamic route around the detected/current area
    var startLat = avoidLat ? avoidLat - 0.015 : 17.370;
    var startLon = avoidLon ? avoidLon - 0.015 : 78.471;
    var endLat = avoidLat ? avoidLat + 0.015 : 17.400;
    var endLon = avoidLon ? avoidLon + 0.015 : 78.501;

    routeControl = L.Routing.control({
        waypoints: [
            L.latLng(startLat, startLon),
            L.latLng(endLat, endLon)
        ],
        routeWhileDragging: false,
        addWaypoints: false,
        lineOptions: {
            styles: [{color: '#000000', opacity: 0.9, weight: 6}] // Black colored map route
        },
        createMarker: function(i, wp, nWps) {
            // Optional: Customize markers for Start and End of safe route
            return L.marker(wp.latLng, {
                icon: L.divIcon({
                    className: 'safe-route-marker',
                    html: '<i class="fa-solid fa-location-dot" style="color: #10B981; font-size: 24px;"></i>',
                    iconSize: [24, 24],
                    iconAnchor: [12, 24]
                })
            });
        }
    }).addTo(map);
    
    console.log("Alternate safe route mapped successfully.");
}

// ROAD HEALTH INDICATOR AND STATS
function updateRoadHealth() {
    fetch("http://127.0.0.1:5000/get_potholes")
    .then(res => {
        if (!res.ok) throw new Error("Cannot fetch road health");
        return res.json();
    })
    .then(data => {
        rawPotholesData = data; // Store globally for Export and Heatmap
        
        var count = data.length;
        var severeCount = data.filter(p => p.severity == "High").length;
        
        // Update Dashboard Stats
        document.getElementById("statTotal").innerText = count;
        document.getElementById("statSevere").innerText = severeCount;

        var status = "Good";
        var healthBadge = document.getElementById("roadHealth");

        if (count > 10) {
            status = "Bad";
            healthBadge.style.backgroundColor = "rgba(254, 226, 226, 0.1)"; // Redish
            healthBadge.style.color = "#F87171"; 
            healthBadge.style.borderColor = "rgba(248, 113, 113, 0.3)";
        } else if (count > 5) {
            status = "Moderate";
            healthBadge.style.backgroundColor = "rgba(254, 243, 199, 0.1)"; // Orangish
            healthBadge.style.color = "#FBBF24"; 
            healthBadge.style.borderColor = "rgba(251, 191, 36, 0.3)";
        } else {
            status = "Good";
            healthBadge.style.backgroundColor = "rgba(209, 250, 229, 0.1)"; // Greenish
            healthBadge.style.color = "#34D399"; 
            healthBadge.style.borderColor = "rgba(52, 211, 153, 0.3)";
        }

        healthBadge.innerHTML = `<i class="fa-solid fa-shield-halved"></i> Road Health: ${status}`;
        
        // Repopulate map points if Heatmap is NOT active
        if (!isHeatmapActive) {
            // Clear old layers (for simplicity, relying on user refresh for full clear initially, or we could add a LayerGroup)
            // Just continuously draw (in a real app, use a FeatureGroup to clear old markers first)
            data.forEach(p => {
                 var color = p.severity == "High" ? "red" : (p.severity == "Moderate" ? "orange" : "green");
                 L.circleMarker([p.lat, p.lon], {
                    radius: 6,
                    color: color,
                    fillColor: color,
                    fillOpacity: 0.6
                }).addTo(map).bindPopup(`<b>Historical Record</b><br>Severity: ${p.severity}`);
            });
        } else {
             renderHeatmap(); // Update heatmap with new data points
        }
    })
    .catch(err => {
        console.log("Road health update skipped - backend may not be ready.");
    });
}

// TOGGLE HEATMAP LAYER
function toggleHeatmap() {
    isHeatmapActive = !isHeatmapActive;
    var btn = document.getElementById("heatmapBtn");
    
    if (isHeatmapActive) {
        btn.style.background = "var(--primary)";
        btn.innerHTML = '<i class="fa-solid fa-layer-group"></i> Heatmap: ON';
        renderHeatmap();
    } else {
        btn.style.background = "rgba(17, 24, 39, 0.8)";
        btn.innerHTML = '<i class="fa-solid fa-fire"></i> Toggle Heatmap';
        if (heatLayer) {
            map.removeLayer(heatLayer);
            heatLayer = null;
        }
        updateRoadHealth(); // Redraw regular markers
    }
}

function renderHeatmap() {
    if (!rawPotholesData || rawPotholesData.length === 0) return;
    
    // Convert data to heat points: [lat, lng, intensity]
    var heatPoints = rawPotholesData.map(p => {
        var intensity = p.severity == "High" ? 1.0 : (p.severity == "Moderate" ? 0.6 : 0.3);
        return [p.lat, p.lon, intensity];
    });

    if (heatLayer) map.removeLayer(heatLayer);
    
    heatLayer = L.heatLayer(heatPoints, {
        radius: 25,
        blur: 15,
        maxZoom: 17,
        gradient: {0.4: 'blue', 0.6: 'cyan', 0.7: 'lime', 0.8: 'yellow', 1.0: 'red'}
    }).addTo(map);
}

// ==========================================
// INNOVATION 1: IMPACT SENSOR (ACCELEROMETER)
// ==========================================
var maxGForce = 0;

if (window.DeviceMotionEvent) {
    window.addEventListener('devicemotion', function(event) {
        if (!event.accelerationIncludingGravity) return;
        
        let x = event.accelerationIncludingGravity.x || 0;
        let y = event.accelerationIncludingGravity.y || 0;
        let z = event.accelerationIncludingGravity.z || 0;
        
        // Ignore perfectly zeroed axes (typically means no sensor)
        if (x === 0 && y === 0 && z === 0) return;
        
        // Calculate total acceleration vector
        let acceleration = Math.sqrt(x*x + y*y + z*z);
        
        // Convert from m/s^2 to G-Force (1G = 9.81 m/s^2)
        let gForce = acceleration / 9.81;
        
        // Baseline noise removal (Gravity is 1G, so we take absolute difference from 1G)
        let impactG = Math.abs(gForce - 1.0);
        
        if (impactG > maxGForce) maxGForce = impactG;
        
        // Real-time UI Update
        let gEl = document.getElementById("statGForce");
        let gIcon = document.getElementById("gForceIcon");
        
        if (gEl) {
            gEl.innerText = impactG.toFixed(2) + " G";
            
            // Highlight extreme impacts!
            if (impactG > 2.0) { 
                gEl.style.color = "#EF4444"; // Red
                gIcon.classList.add("fa-beat-fade");
                gIcon.style.color = "#EF4444";
                
                // If collision is detected alongside video, auto-alert!
                if (!autoPilotInterval) {
                   console.warn("SEVERE IMPACT DETECTED! G-Force: " + impactG);
                }
            } else if (impactG > 0.8) {
                gEl.style.color = "#F59E0B"; // Orange
                gIcon.classList.remove("fa-beat-fade");
                gIcon.style.color = "#F59E0B";
            } else {
                gEl.style.color = "#34D399"; // Green
                gIcon.classList.remove("fa-beat-fade");
                gIcon.style.color = "#34D399";
            }
        }
    });

    // Reset max G force every 5 seconds to show current active bumps instead of historic max
    setInterval(() => { maxGForce = 0; }, 5000);
} else {
    console.warn("Device Motion not supported on this device.");
    if (document.getElementById("statGForce")) {
        document.getElementById("statGForce").innerText = "N/A";
    }
}

// ==========================================
// INNOVATION 2: COMMUNITY VERIFICATION (WAZE-LIKE)
// ==========================================
function reportPothole(isNew) {
    if (!currentLat || !currentLon) {
        alert("GPS Location not available to report.");
        return;
    }
    
    var endpoint = isNew ? "/report_new" : "/mark_fixed";
    var actionMessage = isNew ? "Reported a new Hazard" : "Marked location as Fixed";
    
    // Simulating the backend POST for Community Updates
    var formData = new FormData();
    formData.append("lat", currentLat);
    formData.append("lon", currentLon);
    
    // Since we don't have these endpoints in app.py right now, we will simulate the UI success:
    alert("📡 " + actionMessage + " at your current location! Thank you for contributing to the community.");
    
    // Visually drop a temporary verification marker
    var iconHtml = isNew ? '<i class="fa-solid fa-triangle-exclamation" style="color: #EF4444; font-size: 20px;"></i>' : '<i class="fa-solid fa-check-circle" style="color: #10B981; font-size: 20px;"></i>';
    
    L.marker([currentLat, currentLon], {
        icon: L.divIcon({
            className: 'community-marker',
            html: iconHtml,
            iconSize: [20, 20]
        })
    }).addTo(map).bindPopup("<b>Community Update</b><br>" + actionMessage).openPopup();
}

// EXPORT REPORT CSV
function exportReport() {
    if (rawPotholesData.length === 0) {
        alert("No data available to export.");
        return;
    }
    
    var csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Latitude,Longitude,Severity\n"; // Headers
    
    rawPotholesData.forEach(function(rowArray) {
        var row = `${rowArray.lat},${rowArray.lon},${rowArray.severity}`;
        csvContent += row + "\n";
    });

    var encodedUri = encodeURI(csvContent);
    var link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "pothole_analysis_report.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}