from flask import Flask, request, jsonify
from flask_cors import CORS
from ultralytics import YOLO
import os
import json

app = Flask(__name__)
CORS(app) # Enable CORS for frontend requests

# Load the local trained model
model = YOLO("train/runs/detect/train5/weights/best.pt")

DATA_FILE = "potholes.json"

if not os.path.exists(DATA_FILE):
    with open(DATA_FILE,"w") as f:
        json.dump([],f)
        
@app.route('/detect', methods=['POST'])
def detect():
    if 'image' not in request.files:
        return jsonify({"error": "No image uploaded"}), 400

    file = request.files['image']
    filepath = "temp.jpg"
    file.save(filepath)

    results = model(filepath)

    pothole_found = False
    severity = "Low"

    for r in results:
        if len(r.boxes) > 0:
            pothole_found = True

            # simple severity logic
            if len(r.boxes) >= 3:
                severity = "High"
            elif len(r.boxes) == 2:
                severity = "Moderate"
            else:
                severity = "Low"

    if pothole_found:
        # Get coordinates from frontend if provided, otherwise fallback to defaults
        try:
            lat = float(request.form.get("lat", 17.385))
            lon = float(request.form.get("lon", 78.486))
        except ValueError:
            lat = 17.385
            lon = 78.486

        with open(DATA_FILE,"r") as f:
            data = json.load(f)

        data.append({
            "lat": lat,
            "lon": lon,
            "severity": severity
        })

        with open(DATA_FILE,"w") as f:
            json.dump(data,f)

        return jsonify({
            "pothole": True,
            "lat": lat,
            "lon": lon,
            "severity": severity
        })

    return jsonify({"pothole": False})

@app.route('/alert_authorities', methods=['POST'])
def alert_authorities():
    # In a real scenario, this would send an email or SMS to the authorities
    return jsonify({"status": "success", "message": "Authorities have been notified with location details!"})

@app.route('/get_potholes', methods=['GET'])
def get_potholes():
    if os.path.exists(DATA_FILE):
        with open(DATA_FILE, "r") as f:
            data = json.load(f)
        return jsonify(data)
    return jsonify([])

if __name__ == '__main__':
    app.run(debug=True, port=5000)