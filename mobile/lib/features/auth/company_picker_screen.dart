import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../data/session_controller.dart';
import '../../l10n/app_localizations.dart';

/// Shown after sign-in when the person has a role in more than one company.
class CompanyPickerScreen extends ConsumerWidget {
  const CompanyPickerScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final session = ref.watch(sessionProvider);
    final memberships = session.me?.memberships ?? const [];
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.companyPickerTitle),
        actions: [
          TextButton(
            onPressed: () => ref.read(sessionProvider.notifier).signOut(),
            child: Text(l10n.signOut),
          ),
        ],
      ),
      body: ListView(
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: Text(l10n.companyPickerHelp),
          ),
          for (final m in memberships)
            ListTile(
              title: Text(m.companyName),
              subtitle: Text(m.roleName),
              trailing: const Icon(Icons.chevron_right),
              onTap: () async {
                await ref.read(sessionProvider.notifier).selectCompany(m.companyId);
                if (context.mounted) context.go('/');
              },
            ),
        ],
      ),
    );
  }
}
