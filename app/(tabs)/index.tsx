// app/index.tsx
import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, Platform } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import * as Location from 'expo-location';
import { Audio } from 'expo-av';
import axios from 'axios';
import io from 'socket.io-client';

// Replace with your actual local IP address
const API_BASE = 'http://localhost:5000/api';
const socket = io('http://localhost:5000');

// Type definitions
interface LocationType {
  coords: {
    latitude: number;
    longitude: number;
  };
}

interface EmergencySummary {
  transcription: string;
  condition: string;
  severity: string;
  keywords: string[];
}

export default function EmergencyScreen() {
  const [location, setLocation] = useState<LocationType | null>(null);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [isEmergency, setIsEmergency] = useState<boolean>(false);
  const [emergencyId, setEmergencyId] = useState<string | null>(null);

  useEffect(() => {
    getLocationPermission();
  }, []);

  const getLocationPermission = async (): Promise<void> => {
    try {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission denied', 'Location access is required for emergency services.');
        return;
      }

      let location = await Location.getCurrentPositionAsync({});
      setLocation(location);
    } catch (error) {
      console.error('Location error:', error);
    }
  };

  const startRecording = async (): Promise<void> => {
    try {
      await Audio.requestPermissionsAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      setRecording(recording);
      Alert.alert('Recording', 'Please describe your emergency. Tap "Send Emergency" when done.');
    } catch (err) {
      console.error('Failed to start recording', err);
      Alert.alert('Error', 'Could not start audio recording');
    }
  };

  const sendEmergency = async (): Promise<void> => {
    if (!location) {
      Alert.alert('Error', 'Location not available');
      return;
    }

    try {
      const formData = new FormData();
      
      formData.append('latitude', location.coords.latitude.toString());
      formData.append('longitude', location.coords.longitude.toString());
      formData.append('userId', 'user-' + Date.now());

      if (recording) {
        await recording.stopAndUnloadAsync();
        const uri = recording.getURI();
        
        if (uri) {
          formData.append('audio', {
            uri: uri,
            type: 'audio/m4a',
            name: 'emergency_audio.m4a',
          } as any);
        }
      }

      const response = await axios.post(`${API_BASE}/emergency`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      if (response.data.success) {
        setEmergencyId(response.data.emergencyId);
        setIsEmergency(true);
        
        socket.emit('emergency-alert', {
          emergencyId: response.data.emergencyId,
          location: {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
          },
          summary: response.data.summary,
        });

        Alert.alert('Success', 'Emergency reported! Help is on the way.');
      }
    } catch (error) {
      console.error('Error sending emergency:', error);
      Alert.alert('Error', 'Failed to send emergency alert. Please try again.');
    }
  };

  const handleEmergencyPress = (): void => {
    Alert.alert(
      'Emergency Alert',
      'Do you want to send your location and optionally record an audio message?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Send Location Only', 
          onPress: sendEmergency 
        },
        { 
          text: 'Record Audio', 
          onPress: startRecording 
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        region={{
          latitude: location?.coords.latitude || 37.7749,
          longitude: location?.coords.longitude || -122.4194,
          latitudeDelta: 0.0922,
          longitudeDelta: 0.0421,
        }}
      >
        {location && (
          <Marker
            coordinate={{
              latitude: location.coords.latitude,
              longitude: location.coords.longitude,
            }}
            title="Your Location"
            pinColor="red"
          />
        )}
      </MapView>

      <TouchableOpacity
        style={[styles.emergencyButton, isEmergency && styles.emergencyActive]}
        onPress={handleEmergencyPress}
        disabled={isEmergency}
      >
        <Text style={styles.emergencyText}>
          {isEmergency ? 'HELP IS COMING!' : 'EMERGENCY'}
        </Text>
      </TouchableOpacity>

      {recording && (
        <TouchableOpacity style={styles.recordButton} onPress={sendEmergency}>
          <Text style={styles.recordText}>SEND EMERGENCY</Text>
        </TouchableOpacity>
      )}

      {isEmergency && (
        <View style={styles.statusContainer}>
          <Text style={styles.statusText}>Emergency ID: {emergencyId}</Text>
          <Text style={styles.statusText}>Help is on the way!</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  emergencyButton: {
    position: 'absolute',
    bottom: 30,
    alignSelf: 'center',
    backgroundColor: 'red',
    paddingVertical: 20,
    paddingHorizontal: 40,
    borderRadius: 30,
    elevation: 5,
  },
  emergencyActive: {
    backgroundColor: 'orange',
  },
  emergencyText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  recordButton: {
    position: 'absolute',
    top: 50,
    alignSelf: 'center',
    backgroundColor: 'blue',
    padding: 15,
    borderRadius: 10,
  },
  recordText: {
    color: 'white',
    fontWeight: 'bold',
  },
  statusContainer: {
    position: 'absolute',
    top: 100,
    alignSelf: 'center',
    backgroundColor: 'white',
    padding: 15,
    borderRadius: 10,
    elevation: 3,
  },
  statusText: {
    fontSize: 14,
    fontWeight: 'bold',
    textAlign: 'center',
  },
});