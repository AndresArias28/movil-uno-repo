/// Estados de una solicitud, iguales a los del backend.
enum RequestStatus { nueva, publicada, asignada, enCurso, finalizada, cancelada }

RequestStatus parseStatus(String s) => switch (s) {
      'NUEVA' => RequestStatus.nueva,
      'PUBLICADA' => RequestStatus.publicada,
      'ASIGNADA' => RequestStatus.asignada,
      'EN_CURSO' => RequestStatus.enCurso,
      'FINALIZADA' => RequestStatus.finalizada,
      _ => RequestStatus.cancelada,
    };

String statusLabel(RequestStatus s) => switch (s) {
      RequestStatus.nueva => 'Nueva',
      RequestStatus.publicada => 'Publicada',
      RequestStatus.asignada => 'Asignada',
      RequestStatus.enCurso => 'En curso',
      RequestStatus.finalizada => 'Finalizada',
      RequestStatus.cancelada => 'Cancelada',
    };

/// Sin conductor todavía: es lo que la administradora debe atender.
bool isPending(RequestStatus s) => s == RequestStatus.nueva || s == RequestStatus.publicada;

bool isOpen(RequestStatus s) =>
    s != RequestStatus.finalizada && s != RequestStatus.cancelada;

class ClientInfo {
  ClientInfo({required this.id, required this.phone, this.name, required this.totalRequests});
  final String id;
  final String phone;
  final String? name;
  final int totalRequests;

  /// Cliente que ya ha pedido antes.
  bool get isFrequent => totalRequests > 1;

  factory ClientInfo.fromJson(Map<String, dynamic> j) => ClientInfo(
        id: j['id'] as String,
        phone: j['phone'] as String,
        name: j['name'] as String?,
        totalRequests: (j['totalRequests'] as num?)?.toInt() ?? 1,
      );
}

/// Conductor, como lo manda el backend en los interesados y en el asignado.
class DriverInfo {
  DriverInfo({required this.id, required this.name, required this.phone, this.plate, this.carColor, this.at});
  final String id;
  final String name;
  final String phone;
  final String? plate;
  final String? carColor;

  /// Cuándo se reportó interesado (solo en la lista de interesados).
  final DateTime? at;

  /// "ABC123 blanco", o vacío si el conductor no tiene el carro registrado.
  String get car => [plate, carColor].where((e) => e != null && e.isNotEmpty).join(' ');

  factory DriverInfo.fromJson(Map<String, dynamic> j) => DriverInfo(
        id: j['id'] as String,
        name: j['name'] as String,
        phone: j['phone'] as String,
        plate: j['plate'] as String?,
        carColor: j['carColor'] as String?,
        at: j['at'] == null ? null : DateTime.parse(j['at'] as String).toLocal(),
      );
}

class ServiceRequest {
  ServiceRequest({
    required this.id,
    required this.status,
    required this.createdAt,
    required this.client,
    this.address,
    this.latitude,
    this.longitude,
    this.lastMessageText,
    this.lastMessageType,
    this.answeredFromPhone = false,
    this.line,
    this.interested = const [],
    this.assignedDriver,
  });

  final String id;
  final RequestStatus status;
  final DateTime createdAt;
  final ClientInfo client;
  final String? address;
  final double? latitude;
  final double? longitude;
  final String? lastMessageText;
  final String? lastMessageType;
  final bool answeredFromPhone;

  /// Línea de WhatsApp a la que escribió el cliente. Null si solo hay una o si no se conoce.
  final String? line;

  /// Conductores que se reportaron para este viaje.
  final List<DriverInfo> interested;
  final DriverInfo? assignedDriver;

  bool get hasLocation => latitude != null && longitude != null;

  /// Texto corto para la bandeja.
  String get preview {
    if (address != null && address!.isNotEmpty) return address!;
    if (lastMessageText != null && lastMessageText!.isNotEmpty) return lastMessageText!;
    return switch (lastMessageType) {
      'location' => 'Ubicación enviada',
      'audio' => 'Nota de voz',
      'image' => 'Imagen',
      _ => 'Mensaje sin texto',
    };
  }

  factory ServiceRequest.fromJson(Map<String, dynamic> j) {
    final last = j['lastMessage'] as Map<String, dynamic>?;
    return ServiceRequest(
      id: j['id'] as String,
      status: parseStatus(j['status'] as String),
      createdAt: DateTime.parse(j['createdAt'] as String).toLocal(),
      client: ClientInfo.fromJson(j['client'] as Map<String, dynamic>),
      address: j['address'] as String?,
      latitude: (j['latitude'] as num?)?.toDouble(),
      longitude: (j['longitude'] as num?)?.toDouble(),
      lastMessageText: last?['text'] as String?,
      lastMessageType: last?['type'] as String?,
      answeredFromPhone: j['answeredFromPhoneAt'] != null,
      line: j['line'] as String?,
      interested: ((j['interested'] as List?) ?? const [])
          .map((e) => DriverInfo.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      assignedDriver: j['assignedDriver'] == null
          ? null
          : DriverInfo.fromJson(Map<String, dynamic>.from(j['assignedDriver'] as Map)),
    );
  }
}

/// Un mensaje de la conversación con el cliente.
class ConversationItem {
  ConversationItem({required this.id, required this.incoming, required this.at, this.text, this.type, this.fromPhone = false, this.line, this.latitude, this.longitude, this.hasMedia = false});
  final String id;
  final bool incoming;
  final DateTime at;
  final String? text;
  final String? type;
  final bool fromPhone;
  final String? line;
  final double? latitude;
  final double? longitude;

  /// Trae una nota de voz o una foto que se puede abrir.
  final bool hasMedia;

  factory ConversationItem.fromJson(Map<String, dynamic> j) => ConversationItem(
        id: j['id'] as String,
        incoming: j['direction'] == 'IN',
        at: DateTime.parse(j['at'] as String).toLocal(),
        text: j['text'] as String?,
        type: j['type'] as String?,
        fromPhone: j['source'] == 'CELULAR',
        line: j['line'] as String?,
        latitude: (j['latitude'] as num?)?.toDouble(),
        longitude: (j['longitude'] as num?)?.toDouble(),
        hasMedia: j['hasMedia'] == true,
      );
}
