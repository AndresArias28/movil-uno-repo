class AppUser {
  final String id, name, role;
  AppUser(Map<String, dynamic> json)
    : id = json['id'],
      name = json['name'],
      role = json['role'];
}

class Interest {
  final String driverId, name, createdAt;
  Interest(Map<String, dynamic> json)
    : driverId = json['driverId'],
      name = (json['driver']?['name'] ?? '') as String,
      createdAt = (json['createdAt'] ?? '') as String;
}

class TripRequest {
  final String id, status, createdAt;
  final String? address, clientName, clientPhone, assignedDriverId;
  final double? latitude, longitude;
  final List<Interest> interests;
  final List<Map<String, dynamic>> messages, outbound;
  TripRequest(Map<String, dynamic> json)
    : id = json['id'],
      status = json['status'],
      createdAt = json['createdAt'],
      address = json['address'],
      clientName = json['client']?['profileName'],
      clientPhone = json['client']?['phone'],
      assignedDriverId = json['assignedDriverId'],
      latitude = (json['latitude'] as num?)?.toDouble(),
      longitude = (json['longitude'] as num?)?.toDouble(),
      interests =
          ((json['interests'] as List?) ?? [])
              .map((e) => Interest(Map<String, dynamic>.from(e)))
              .toList(),
      messages =
          ((json['messages'] as List?) ?? [])
              .map((e) => Map<String, dynamic>.from(e))
              .toList(),
      outbound =
          ((json['outbound'] as List?) ?? [])
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
}

class Driver {
  final String id, name, phone;
  final String? movilNumber, plate;
  final int? monthlyFee;
  final bool active;
  final List<String> dueMonths;
  final int dueAmount;
  Driver(Map<String, dynamic> json)
    : id = json['id'],
      name = json['name'],
      phone = json['phone'],
      movilNumber = json['movilNumber'],
      plate = json['plate'],
      monthlyFee = json['monthlyFee'],
      active = json['active'] ?? true,
      dueMonths = ((json['debt']?['months'] as List?) ?? []).cast<String>(),
      dueAmount = json['debt']?['amount'] ?? 0;
}
