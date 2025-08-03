const passengerBtn = document.getElementById('passenger-btn');
const driverBtn = document.getElementById('driver-btn');
const passengerView = document.getElementById('passenger-view');
const driverView = document.getElementById('driver-view');
const driverStatusToggle = document.getElementById('driver-status-toggle');
const driverStatusText = document.getElementById('driver-status-text');
const rideRequestContainer = document.getElementById('ride-request-container');

const destinationInput = document.getElementById('destination-input');
const searchBtn = document.getElementById('search-btn');
const bookingDetails = document.getElementById('booking-details');
const destText = document.getElementById('dest-text');
const distText = document.getElementById('dist-text');
const fareText = document.getElementById('fare-text');
const bookBtn = document.getElementById('book-btn');
const cancelRideBtn = document.getElementById('cancel-ride-btn');

const mainPanel = document.getElementById('main-panel');
const rideStatusView = document.getElementById('ride-status-view');
const rideStatusHeader = document.getElementById('ride-status-header');
const rideStatusMessage = document.getElementById('ride-status-message');
const assignedDriverInfo = document.getElementById('assigned-driver-info');
const driverAvatar = document.getElementById('driver-avatar');
const driverName = document.getElementById('driver-name');
const driverVehicleInfo = document.getElementById('driver-vehicle-info');
const contactDriverButtons = document.getElementById('contact-driver-buttons');
const callDriverBtn = document.getElementById('call-driver-btn');
const whatsappDriverBtn = document.getElementById('whatsapp-driver-btn');

const GUINEA_CONAKRY_COORDS = [9.537, -13.677];
const BASE_FARE = 15000; // GNF
const PER_KM_FARE = 5000; // GNF
const AVG_SPEED_KMPH = 25; // Average speed in urban area

let map;
let userMarker, destinationMarker;
let routePolyline;
let markers = {};
let localState = {
    role: 'passenger', // 'passenger' or 'driver'
    status: 'idle', // passenger: idle, searching, in-ride | driver: offline, available, on-ride
    lat: GUINEA_CONAKRY_COORDS[0],
    lng: GUINEA_CONAKRY_COORDS[1],
    destination: null,
    // Driver-specific props
    vehicle: { make: 'Toyota', model: 'Camry', plate: 'RC-1234-GN' },
    phone: '224620000000', // Dummy phone number
};
let destinationCoords = null;
let currentRideId = null;
let audioContext;
let notificationSoundBuffer;

function setupAudio() {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    fetch('sound.mp3')
        .then(response => response.arrayBuffer())
        .then(arrayBuffer => audioContext.decodeAudioData(arrayBuffer))
        .then(buffer => {
            notificationSoundBuffer = buffer;
        })
        .catch(e => console.error("Error with decoding audio data", e));
}

function playNotificationSound() {
    if (!notificationSoundBuffer || !audioContext) return;
     if (audioContext.state === 'suspended') {
        audioContext.resume();
    }
    const source = audioContext.createBufferSource();
    source.buffer = notificationSoundBuffer;
    source.connect(audioContext.destination);
    source.start(0);
}

const carIcon = L.icon({
    iconUrl: 'car.png',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
});

const userIcon = L.icon({
    iconUrl: 'user.png',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
});

function setupMap() {
    map = L.map('map').setView(GUINEA_CONAKRY_COORDS, 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors'
    }).addTo(map);

    userMarker = L.marker(GUINEA_CONAKRY_COORDS, { icon: userIcon }).addTo(map);
    userMarker.bindPopup("C'est vous !");
    
    // Resume audio context on first user interaction with the map
    map.on('click', () => {
        if (audioContext && audioContext.state === 'suspended') {
            audioContext.resume();
        }
    });
}

function updateUIForRole() {
    if (localState.role === 'passenger') {
        passengerBtn.classList.add('active');
        driverBtn.classList.remove('active');
        passengerView.classList.remove('hidden');
        driverView.classList.add('hidden');
        rideRequestContainer.classList.add('hidden');
        updatePassengerUI();
    } else { // driver
        passengerBtn.classList.remove('active');
        driverBtn.classList.add('active');
        passengerView.classList.add('hidden');
        driverView.classList.remove('hidden');
        rideStatusView.classList.add('hidden');
        bookingDetails.classList.add('hidden');
    }
}

function updatePassengerUI() {
    const ride = currentRideId ? room.roomState.rides?.[currentRideId] : null;
    
    if (ride && ride.passengerId === room.clientId) {
        passengerView.classList.add('hidden');
        rideStatusView.classList.remove('hidden');
        cancelRideBtn.classList.remove('hidden');
        contactDriverButtons.classList.add('hidden');

        if (ride.status === 'searching') {
            rideStatusHeader.innerText = "Recherche d'un chauffeur...";
            rideStatusMessage.innerText = "Nous trouvons le chauffeur le plus proche.";
            assignedDriverInfo.classList.add('hidden');
        } else if (ride.status === 'in-progress' && ride.driverId) {
            const driverPresence = room.presence[ride.driverId];
            const driverPeer = room.peers[ride.driverId];
            if (!driverPeer || !driverPresence) return; // Wait for data sync

            rideStatusHeader.innerText = "Chauffeur en route !";
            rideStatusMessage.innerText = `${driverPeer.username} arrive.`;
            assignedDriverInfo.classList.remove('hidden');
            driverAvatar.src = driverPeer.avatarUrl;
            driverName.innerText = driverPeer.username;
            driverVehicleInfo.innerText = `${driverPresence.vehicle.make} ${driverPresence.vehicle.model} (${driverPresence.vehicle.plate})`;

            contactDriverButtons.classList.remove('hidden');
            callDriverBtn.onclick = () => window.open(`tel:${driverPresence.phone}`);
            whatsappDriverBtn.onclick = () => window.open(`https://wa.me/${driverPresence.phone}`);
            cancelRideBtn.innerText = "Annuler la course";

            // Draw route from driver to passenger
            const driverPos = [driverPresence.lat, driverPresence.lng];
            const passengerPos = [ride.pickup.lat, ride.pickup.lng];
            drawRoute(driverPos, passengerPos);
            map.fitBounds([driverPos, passengerPos], { padding: [70, 70] });

        } else if (ride.status === 'completed') {
            resetToIdlePassenger();
            alert("Course terminée. Merci d'avoir choisi Kayèsso !");
        } else if (ride.status === 'cancelled') {
             resetToIdlePassenger();
             alert("La course a été annulée.");
        }
    } else {
       resetToIdlePassenger();
    }
}

function resetToIdlePassenger() {
    passengerView.classList.remove('hidden');
    rideStatusView.classList.add('hidden');
    contactDriverButtons.classList.add('hidden');
    localState.status = 'idle';
    currentRideId = null;
    if(routePolyline) map.removeLayer(routePolyline);
    if(destinationMarker) map.removeLayer(destinationMarker);
    destinationInput.value = '';
    bookingDetails.classList.add('hidden');
    map.setView([localState.lat, localState.lng], 13);
}

function updateDriverUI(myRide) {
    if (myRide && myRide.driverId === room.clientId && myRide.status === 'in-progress') {
        localState.status = 'on-ride';
        driverStatusToggle.checked = true;
        driverStatusToggle.disabled = true;
        driverStatusText.innerText = `En course vers ${myRide.passengerName}.`;
        rideRequestContainer.classList.add('hidden'); // Hide other requests
        
        const passengerPos = [myRide.pickup.lat, myRide.pickup.lng];
        const myPos = [localState.lat, localState.lng];
        drawRoute(myPos, passengerPos);
        map.fitBounds([myPos, passengerPos], { padding: [70, 70] });

        // In a real app, show buttons to complete/cancel
    } else {
        localState.status = driverStatusToggle.checked ? 'available' : 'offline';
        driverStatusToggle.disabled = false;
        driverStatusText.innerText = `Vous êtes ${localState.status === 'available' ? 'en ligne et disponible' : 'hors ligne'}.`;
        if (routePolyline) map.removeLayer(routePolyline);
    }
}

function drawRoute(startLatLng, endLatLng) {
    if (routePolyline) {
        map.removeLayer(routePolyline);
    }
    // Note: This is a straight line. A real app would use a routing service.
    routePolyline = L.polyline([startLatLng, endLatLng], { color: 'blue', dashArray: '5, 10' }).addTo(map);
}

async function main() {
    window.room = new WebsimSocket();
    await room.initialize();
    
    const me = room.peers[room.clientId];
    document.getElementById('user-avatar').src = me.avatarUrl;
    document.getElementById('user-name').innerHTML = me.username;

    setupMap();
    setupAudio();

    // Initial presence update
    room.updatePresence({ ...localState });

    // Geolocation
    navigator.geolocation.watchPosition(pos => {
        localState.lat = pos.coords.latitude;
        localState.lng = pos.coords.longitude;
        room.updatePresence({ lat: localState.lat, lng: localState.lng });
        
        map.panTo([localState.lat, localState.lng]);
        userMarker.setLatLng([localState.lat, localState.lng]);
    }, err => {
        console.warn('Geolocation Error:', err);
        alert("Impossible d'obtenir votre géolocalisation. Assurez-vous d'avoir autorisé l'accès.");
    }, { enableHighAccuracy: true });

    // Handle role switching
    passengerBtn.addEventListener('click', () => {
        if(localState.status === 'on-ride') return; // Cannot switch mid-ride
        localState.role = 'passenger';
        localState.status = 'idle';
        room.updatePresence({ role: 'passenger', status: 'idle' });
        updateUIForRole();
    });

    driverBtn.addEventListener('click', () => {
        if(localState.status === 'in-ride') return; // Cannot switch mid-ride
        localState.role = 'driver';
        localState.status = driverStatusToggle.checked ? 'available' : 'offline';
        room.updatePresence({ role: 'driver', status: localState.status });
        updateUIForRole();
    });
    
    driverStatusToggle.addEventListener('change', (e) => {
        localState.status = e.target.checked ? 'available' : 'offline';
        room.updatePresence({ status: localState.status });
        driverStatusText.innerText = `Vous êtes ${localState.status === 'available' ? 'en ligne et disponible' : 'hors ligne'}.`;
    });

    // Handle passenger booking flow
    searchBtn.addEventListener('click', async () => {
        const query = destinationInput.value;
        if (!query) return;

        // Simulate geocoding with OpenStreetMap Nominatim
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${query}, Guinea`);
        const results = await response.json();
        
        if (results && results.length > 0) {
            const bestResult = results[0];
            destinationCoords = [parseFloat(bestResult.lat), parseFloat(bestResult.lon)];
            destText.innerText = bestResult.display_name.split(',').slice(0,2).join(',');

            if(destinationMarker) map.removeLayer(destinationMarker);
            destinationMarker = L.marker(destinationCoords).addTo(map);

            const userPoint = turf.point([localState.lng, localState.lat]);
            const destPoint = turf.point([destinationCoords[1], destinationCoords[0]]);
            const distance = turf.distance(userPoint, destPoint, { units: 'kilometers' });
            
            distText.innerText = `${distance.toFixed(2)} km`;
            const fare = BASE_FARE + distance * PER_KM_FARE;
            fareText.innerText = `${Math.ceil(fare / 1000) * 1000} GNF`; // Round to nearest 1000
            
            // Estimate time
            const timeHours = distance / AVG_SPEED_KMPH;
            const timeMinutes = Math.round(timeHours * 60);
            const timeText = document.createElement('p');
            timeText.innerHTML = `<strong>Durée estimée :</strong> <span>${timeMinutes} min</span>`;
            
            const existingTime = bookingDetails.querySelector('.time-estimate');
            if(existingTime) existingTime.remove();
            timeText.classList.add('time-estimate');
            bookingDetails.insertBefore(timeText, bookBtn);

            bookingDetails.classList.remove('hidden');
            map.fitBounds([userMarker.getLatLng(), destinationMarker.getLatLng()], { padding: [50, 50] });

        } else {
            alert("Destination non trouvée.");
        }
    });

    bookBtn.addEventListener('click', () => {
        if (!destinationCoords) return;
        
        localState.status = 'searching';
        currentRideId = `ride_${room.clientId}_${Date.now()}`;
        
        room.updatePresence({ status: localState.status });
        room.updateRoomState({
            rides: {
                [currentRideId]: {
                    id: currentRideId,
                    passengerId: room.clientId,
                    passengerName: room.peers[room.clientId].username,
                    pickup: { lat: localState.lat, lng: localState.lng },
                    destination: { lat: destinationCoords[0], lng: destinationCoords[1] },
                    status: 'searching', // searching -> in-progress -> completed
                    driverId: null,
                    createdAt: Date.now()
                }
            }
        });
        updatePassengerUI();
    });
    
    cancelRideBtn.addEventListener('click', () => {
        if(currentRideId && room.roomState.rides?.[currentRideId]) {
            const currentRide = room.roomState.rides[currentRideId];
            // Only passenger or assigned driver can cancel
            if(currentRide.passengerId === room.clientId || currentRide.driverId === room.clientId) {
                room.updateRoomState({
                    rides: {
                        [currentRideId]: {
                            ...currentRide,
                            status: 'cancelled',
                        }
                    }
                });
            }
        }
    });


    // Main real-time subscription loop
    room.subscribePresence(presence => {
        const allClientIds = Object.keys(presence);
        const myId = room.clientId;

        // Remove markers for disconnected clients
        Object.keys(markers).forEach(id => {
            if (!allClientIds.includes(id)) {
                map.removeLayer(markers[id]);
                delete markers[id];
            }
        });
        
        // Add/Update markers for all clients
        for (const id in presence) {
            if (id === myId) continue; // Don't draw a marker for myself
            
            const p = presence[id];
            if (!p.lat || !p.lng || p.role !== 'driver' || p.status !== 'available') {
                 if(markers[id]) {
                     map.removeLayer(markers[id]);
                     delete markers[id];
                 }
                 continue;
            }

            if (!markers[id]) {
                markers[id] = L.marker([p.lat, p.lng], { icon: carIcon }).addTo(map);
                const driverPeer = room.peers[id];
                if (driverPeer) {
                    markers[id].bindPopup(`Chauffeur: ${driverPeer.username}`);
                }
            } else {
                markers[id].setLatLng([p.lat, p.lng]);
            }
        }
    });
    
    // Listen to room state changes (for rides)
    room.subscribeRoomState(roomState => {
        const rides = roomState.rides || {};
        
        // For passengers: check status of their ride
        if (localState.role === 'passenger') {
            updatePassengerUI();
        }

        // For drivers: check for new ride requests
        if (localState.role === 'driver' && localState.status === 'available') {
            const searchingRides = Object.values(rides).filter(r => r.status === 'searching');
            
            // Clear old requests
            rideRequestContainer.innerHTML = ''; 

            if (searchingRides.length > 0) {
                rideRequestContainer.classList.remove('hidden');

                searchingRides.forEach(ride => {
                    // Simple logic: show request to all available drivers. A real app would filter by distance.
                    playNotificationSound();
                    const requestDiv = document.createElement('div');
                    requestDiv.className = 'ride-request-card';
                    requestDiv.innerHTML = `
                        <h4>Nouvelle course</h4>
                        <p>Client: <strong>${ride.passengerName}</strong></p>
                        <p>Départ à proximité.</p>
                        <button class="accept-btn">Accepter</button>
                    `;
                    requestDiv.querySelector('.accept-btn').onclick = () => {
                        // Optimistic update
                        localState.status = 'on-ride';
                        room.updatePresence({ status: 'on-ride' });
                        
                        // Attempt to claim the ride
                        room.updateRoomState({
                            rides: {
                                [ride.id]: {
                                    ...ride,
                                    status: 'in-progress',
                                    driverId: room.clientId,
                                }
                            }
                        });
                        
                        // Let's assume the ride is completed after 30 seconds for this demo
                        setTimeout(() => {
                             const latestRideState = room.roomState.rides?.[ride.id];
                             // Make sure we still own the ride before completing it
                             if(latestRideState && latestRideState.driverId === room.clientId) {
                                room.updateRoomState({
                                    rides: { [ride.id]: { ...latestRideState, status: 'completed' } }
                                });
                                localState.status = 'available';
                                room.updatePresence({status: 'available'});
                                updateDriverUI(null);
                             }
                        }, 30000);
                    };
                    rideRequestContainer.appendChild(requestDiv);
                });
            } else {
                 rideRequestContainer.classList.add('hidden');
            }
        }
        
        // For all drivers: Update UI based on whether they are in a ride
        if (localState.role === 'driver') {
            const myRide = Object.values(rides).find(r => r.driverId === room.clientId && r.status !== 'completed' && r.status !== 'cancelled');
            updateDriverUI(myRide);
            // If my ride was cancelled by passenger, I become available again
            if (localState.status === 'on-ride' && !myRide) {
                 localState.status = 'available';
                 room.updatePresence({status: 'available'});
                 updateDriverUI(null);
            }
        }
    });

}

main();