from inference_sdk import InferenceHTTPClient
import cv2

client = InferenceHTTPClient(
    api_url="https://detect.roboflow.com",
    api_key="xoHLZZkYVjl4i3fXxdWR"
)
image_path = "road.jpg"

result = client.infer(image_path, model_id="find-potholes/1")

image = cv2.imread(image_path)

for prediction in result["predictions"]:
    
    x = int(prediction["x"])
    y = int(prediction["y"])
    w = int(prediction["width"])
    h = int(prediction["height"])

    x1 = int(x - w/2)
    y1 = int(y - h/2)
    x2 = int(x + w/2)
    y2 = int(y + h/2)

    cv2.rectangle(image, (x1,y1), (x2,y2), (0,0,255), 3)
    cv2.putText(image, "Pothole", (x1,y1-10),
                cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0,0,255), 2)

cv2.imshow("Pothole Detection", image)

cv2.waitKey(0)
cv2.destroyAllWindows()