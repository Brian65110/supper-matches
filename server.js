const express = require('express');
const http = require('http');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const DERIV_APP_ID = "1089"; 
const symbols = ["R_10", "R_25", "R_50", "R_75", "R_100"];

// Structure analytics objects to hold rolling digit counts
let marketStats = {};
symbols.forEach(sym => {
    marketStats[sym] = { buffer: [], confidence: 85, prediction: 0, frequencies: Array(10).fill(0) };
});

let currentCycleTime = 15;

// Global 15-second loop mechanism
setInterval(() => {
    currentCycleTime--;
    
    if (currentCycleTime <= 5 && currentCycleTime > 0) {
        symbols.forEach(symbol => {
            const data = marketStats[symbol];
            if (data.buffer.length > 0) {
                const counts = Array(10).fill(0);
                data.buffer.forEach(d => counts[d]++);
                data.frequencies = counts; // Save tracking weights map array
                
                const maxTicks = Math.max(...counts);
                data.prediction = counts.indexOf(maxTicks);
                data.confidence = Math.min(95, Math.max(85, Math.round((maxTicks / data.buffer.length) * 100) + 74));
            }
        });
    } else if (currentCycleTime <= 0) {
        currentCycleTime = 15;
        symbols.forEach(symbol => {
            marketStats[symbol].buffer = [];
            marketStats[symbol].frequencies = Array(10).fill(0);
        });
    }

    broadcastToFrontend({
        type: "CYCLE_UPDATE",
        timer: currentCycleTime,
        stats: marketStats
    });
}, 1000);

function initDerivStream() {
    const derivWs = new WebSocket(`wss://://derivws.com{DERIV_APP_ID}`);

    derivWs.on('open', () => {
        console.log("-> Connected to Deriv Websocket Stream Matrix.");
        symbols.forEach(sym => derivWs.send(JSON.stringify({ ticks: sym })));
    });

    derivWs.on('message', (data) => {
        const res = JSON.parse(data);
        if (res.tick && currentCycleTime > 5) {
            const { symbol, quote } = res.tick;
            if (marketStats[symbol]) {
                const digit = parseInt(quote.toString().slice(-1), 10);
                marketStats[symbol].buffer.push(digit);
            }
        }
    });

    derivWs.on('close', () => {
        setTimeout(initDerivStream, 5000);
    });
}

function broadcastToFrontend(payload) {
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(payload));
        }
    });
}

app.use(express.static(__dirname + '/public'));

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log("==================================================");
    console.log(`Supper Matches is live on Port: ${PORT}`);
    console.log("==================================================");
    initDerivStream();
});
