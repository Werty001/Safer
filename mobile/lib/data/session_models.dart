/// A company the person can act in, with their role and permissions there (`GET /v1/me`).
class Membership {
  const Membership({
    required this.companyId,
    required this.companyName,
    required this.roleId,
    required this.roleName,
    required this.permissions,
  });

  factory Membership.fromJson(Map<String, dynamic> json) => Membership(
    companyId: json['company_id'] as String,
    companyName: json['company_name'] as String,
    roleId: json['role_id'] as String,
    roleName: json['role_name'] as String,
    permissions: (json['permissions'] as List).cast<String>(),
  );

  final String companyId;
  final String companyName;
  final String roleId;
  final String roleName;
  final List<String> permissions;

  Map<String, dynamic> toJson() => {
    'company_id': companyId,
    'company_name': companyName,
    'role_id': roleId,
    'role_name': roleName,
    'permissions': permissions,
  };
}

class Me {
  const Me({
    required this.userId,
    required this.email,
    required this.displayName,
    required this.memberships,
  });

  factory Me.fromJson(Map<String, dynamic> json) {
    final user = json['user'] as Map<String, dynamic>;
    return Me(
      userId: user['id'] as String,
      email: user['email'] as String,
      displayName: user['display_name'] as String,
      memberships: (json['memberships'] as List)
          .map((m) => Membership.fromJson(m as Map<String, dynamic>))
          .toList(),
    );
  }

  final String userId;
  final String email;
  final String displayName;
  final List<Membership> memberships;

  Map<String, dynamic> toJson() => {
    'user': {'id': userId, 'email': email, 'display_name': displayName},
    'memberships': memberships.map((m) => m.toJson()).toList(),
  };
}

/// What is kept on the phone between launches: the refresh token, the last known [Me] (so the app opens offline)
/// and the company the person was working in.
class StoredSession {
  const StoredSession({required this.refreshToken, this.me, this.companyId});

  final String refreshToken;
  final Me? me;
  final String? companyId;
}
