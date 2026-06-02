import 'dart:io';

import 'package:flutter/material.dart';

import 'screens/root_screen.dart';
import 'theme/app_theme.dart';

class FormdApp extends StatelessWidget {
  const FormdApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Formd',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: AppColors.background,
        colorScheme: const ColorScheme.dark(
          primary: AppColors.accent,
          surface: AppColors.surface,
          onSurface: AppColors.foreground,
        ),
        fontFamily: Platform.isIOS ? 'Avenir Next' : null,
        useMaterial3: true,
      ),
      home: const RootScreen(),
    );
  }
}
