const express = require('express');
const app = express();
const PORT = 3000;

app.use(express.json());

let latestDetection = {
    message: "No data received yet.",
    timestamp: null
};

app.post('/webhook/inference', (req, res) => {
    // Update the global variable with the incoming JSON
    latestDetection = {
        ...req.body,
        server_received_at: new Date().toISOString()
    };

    console.log(`[${req.body.timestamp}] Status Updated: ${req.body.door_status}`);
    res.json({ success: true });
});

app.get('/status', (req, res) => {
    res.json(latestDetection);
});

app.get('/view', (req, res) => {
    res.send(`
        <html>
            <body style="background: #121212; color: #00ff00; font-family: monospace; padding: 20px;">
                <h1>Latest Door Status</h1>
                <pre id="data">Waiting for data...</pre>
                <script>
                    setInterval(async () => {
                        const res = await fetch('/status');
                        const data = await res.json();
                        document.getElementById('data').textContent = JSON.stringify(data, null, 4);
                    }, 1000);
                </script>
            </body>
        </html>
    `);
});

app.get('/health', (req, res) => res.json({ status: 'running' }));

app.listen(PORT, () => {
    console.log(`Express Hub running on http://localhost:3000`);
    console.log(`View latest JSON at: http://localhost:3000/status`);
});