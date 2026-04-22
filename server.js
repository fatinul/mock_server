const express = require('express');
const app = express();
const PORT = 3000;

app.use(express.json());

// This is the endpoint the Python script will hit every 1 second
app.post('/webhook/inference', (req, res) => {
    const { door_status, inference_ms, detections, timestamp } = req.body;

    // 1. Log the data (or save to DB / emit to Socket.io)
    console.log(`[${timestamp}] Door is: ${door_status.toUpperCase()} (${inference_ms}ms)`);

    if (door_status === "door_open") {
        // You could trigger an alert logic here
        // console.log("ALERT: Door has been detected open!");
    }

    // 2. Respond to Python to acknowledge receipt
    res.json({ success: true, received: true });
});

app.get('/health', (req, res) => res.json({ status: 'running' }));

app.listen(PORT, () => {
    console.log(`Express Hub running on http://localhost:${PORT}`);
    console.log(`Listening for RTSP inference updates at /webhook/inference`);
});