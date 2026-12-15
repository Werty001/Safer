import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/router.dart';
import '../../data/session_controller.dart';
import '../../l10n/app_localizations.dart';

/// Home. Features add their entry points here as they land; for now it shows who is signed in and where.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final session = ref.watch(sessionProvider);
    final membership = session.membership;
    final canSwitch = (session.me?.memberships.length ?? 0) > 1;
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.appTitle),
        actions: [
          TextButton(
            onPressed: () => ref.read(sessionProvider.notifier).signOut(),
            child: Text(l10n.signOut),
          ),
        ],
      ),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (session.me != null)
                Text(
                  l10n.homeGreeting(session.me!.displayName),
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              if (membership != null) ...[
                const SizedBox(height: 8),
                Text(l10n.homeCompany(membership.companyName, membership.roleName)),
              ] else
                Text(l10n.homeNoCompany),
              if (session.offline) ...[
                const SizedBox(height: 8),
                Text(l10n.homeOffline),
              ],
              if (canSwitch) ...[
                const SizedBox(height: 16),
                OutlinedButton(
                  onPressed: () => context.go(companyPath),
                  child: Text(l10n.homeSwitchCompany),
                ),
              ],
              const SizedBox(height: 24),
              Text(l10n.homeEmpty),
            ],
          ),
        ),
      ),
    );
  }
}
