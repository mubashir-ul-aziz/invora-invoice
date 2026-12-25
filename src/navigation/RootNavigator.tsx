import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { withReadOnlyGate } from '@/components/account/ReadOnlyGate';
import { AppHeader } from '@/components/shared/AppHeader';
import { useReduceMotion } from '@/lib/useReduceMotion';
import { PricingScreen } from '@/screens/subscription/PricingScreen';
import { BusinessScreen } from '@/screens/business/BusinessScreen';
import { BusinessSettingsScreen } from '@/screens/business/BusinessSettingsScreen';
import { EditBusinessScreen } from '@/screens/business/EditBusinessScreen';
import { InvoiceSettingsScreen } from '@/screens/business/InvoiceSettingsScreen';
import { PaymentMethodFormScreen } from '@/screens/paymentMethod/PaymentMethodFormScreen';
import { PaymentMethodsScreen } from '@/screens/paymentMethod/PaymentMethodsScreen';
import { DigitalCardScreen } from '@/screens/businessCard/DigitalCardScreen';
import { QRCodeScreen } from '@/screens/businessCard/QRCodeScreen';
import { ShareCardScreen } from '@/screens/businessCard/ShareCardScreen';
import { CreateCustomerScreen } from '@/screens/customer/CreateCustomerScreen';
import { CustomerDetailScreen } from '@/screens/customer/CustomerDetailScreen';
import { CustomerHistoryScreen } from '@/screens/customer/CustomerHistoryScreen';
import { CustomerListScreen } from '@/screens/customer/CustomerListScreen';
import { EditCustomerScreen } from '@/screens/customer/EditCustomerScreen';
import { DashboardScreen } from '@/screens/dashboard/DashboardScreen';
import { CreateInvoiceItemsScreen } from '@/screens/invoice/CreateInvoiceItemsScreen';
import { EditInvoiceScreen } from '@/screens/invoice/EditInvoiceScreen';
import { EditInvoiceLineScreen } from '@/screens/invoice/EditInvoiceLineScreen';
import { InvoiceDetailScreen } from '@/screens/invoice/InvoiceDetailScreen';
import { InvoiceListScreen } from '@/screens/invoice/InvoiceListScreen';
import { InvoiceReviewScreen } from '@/screens/invoice/InvoiceReviewScreen';
import { CustomInvoiceTypeScreen } from '@/screens/invoiceType/CustomInvoiceTypeScreen';
import { InvoiceTypeSelectionScreen } from '@/screens/invoiceType/InvoiceTypeSelectionScreen';
import { CreateItemScreen } from '@/screens/item/CreateItemScreen';
import { EditItemScreen } from '@/screens/item/EditItemScreen';
import { ItemListScreen } from '@/screens/item/ItemListScreen';
import { EditPaymentScreen } from '@/screens/payment/EditPaymentScreen';
import { PaymentHistoryScreen } from '@/screens/payment/PaymentHistoryScreen';
import { RecordPaymentScreen } from '@/screens/payment/RecordPaymentScreen';
import { InvoicePdfPreviewScreen } from '@/screens/pdf/InvoicePdfPreviewScreen';
import { BackupScreen } from '@/screens/backup/BackupScreen';
import { CloudBackupHistoryScreen } from '@/screens/cloudBackup/CloudBackupHistoryScreen';
import { CloudBackupScreen } from '@/screens/cloudBackup/CloudBackupScreen';
import { UpgradeStorageScreen } from '@/screens/cloudBackup/UpgradeStorageScreen';
import { ExampleInvoiceScreen } from '@/screens/exampleInvoice/ExampleInvoiceScreen';
import { ExampleInvoicesScreen } from '@/screens/exampleInvoice/ExampleInvoicesScreen';
import { HelpFeedbackScreen } from '@/screens/help/HelpFeedbackScreen';
import { HowToUseScreen } from '@/screens/help/HowToUseScreen';
import { ReferEarnScreen } from '@/screens/referral/ReferEarnScreen';
import { AccountScreen } from '@/screens/settings/AccountScreen';
import { InvoiceTemplatesScreen } from '@/screens/settings/InvoiceTemplatesScreen';
import { SecurityScreen } from '@/screens/settings/SecurityScreen';
import { SettingsScreen } from '@/screens/settings/SettingsScreen';

import { MainTabBar } from './MainTabBar';
import { MAIN_TABS, type MainTabParamList } from './tabs';
import { screenTransition } from './transitions';
import type { RootStackParamList } from './types';


/**
 * Screens that create or edit business records. While business data is
 * read-only after Sign Out they show the read-only notice instead (see
 * `withReadOnlyGate`). Built once here so the wrapped components keep a
 * stable identity across renders.
 */
const Gated = {
  EditBusinessScreen: withReadOnlyGate(EditBusinessScreen),
  InvoiceSettingsScreen: withReadOnlyGate(InvoiceSettingsScreen),
  PaymentMethodsScreen: withReadOnlyGate(PaymentMethodsScreen),
  PaymentMethodFormScreen: withReadOnlyGate(PaymentMethodFormScreen),
  InvoiceTypeSelectionScreen: withReadOnlyGate(InvoiceTypeSelectionScreen),
  CustomInvoiceTypeScreen: withReadOnlyGate(CustomInvoiceTypeScreen),
  CreateItemScreen: withReadOnlyGate(CreateItemScreen),
  EditItemScreen: withReadOnlyGate(EditItemScreen),
  CreateCustomerScreen: withReadOnlyGate(CreateCustomerScreen),
  EditCustomerScreen: withReadOnlyGate(EditCustomerScreen),
  CreateInvoiceItemsScreen: withReadOnlyGate(CreateInvoiceItemsScreen),
  EditInvoiceLineScreen: withReadOnlyGate(EditInvoiceLineScreen),
  InvoiceReviewScreen: withReadOnlyGate(InvoiceReviewScreen),
  EditInvoiceScreen: withReadOnlyGate(EditInvoiceScreen),
  RecordPaymentScreen: withReadOnlyGate(RecordPaymentScreen),
  EditPaymentScreen: withReadOnlyGate(EditPaymentScreen),
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

/** Long enough for the Dashboard to appear and its start fade to finish before the other tabs are built. */
const PRELOAD_TABS_DELAY_MS = 600;

/**
 * App shell: a bottom tab navigator (Dashboard / Invoices / Customers /
 * Settings, see `tabs.ts`) whose tabs each host a stack of every screen. The
 * tabs stay mounted while you switch between them, so each keeps its own
 * history and screen state (filters, search, scroll), and the one shared
 * `MainTabBar` highlights the tab you're in on every screen.
 */
export function RootNavigator() {
  const [preloadTabs, setPreloadTabs] = useState(false);
  useEffect(() => {
    // Web (used for development and browser tests) builds each tab when it is first opened.
    if (Platform.OS === 'web') {
      return undefined;
    }
    const timer = setTimeout(() => setPreloadTabs(true), PRELOAD_TABS_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Tab.Navigator
      initialRouteName="DashboardTab"
      backBehavior="firstRoute"
      // A quick cross-fade between tabs; nothing moves, so it also suits "reduce motion".
      screenOptions={{ headerShown: false, animation: 'fade' }}
      tabBar={(props) => <MainTabBar {...props} />}
    >
      {MAIN_TABS.map((tab) => (
        <Tab.Screen key={tab.key} name={tab.route} options={{ title: tab.label, lazy: !(tab.preload && preloadTabs) }}>
          {() => <TabStack initialRouteName={tab.rootScreen} />}
        </Tab.Screen>
      ))}
    </Tab.Navigator>
  );
}

/**
 * One tab's stack. Every tab registers every screen so existing
 * `navigation.navigate('InvoiceDetail', …)` calls push onto the current tab
 * instead of jumping tabs; use `navigateToTab` to go to another tab's root.
 */
function TabStack({ initialRouteName }: { initialRouteName: keyof RootStackParamList }) {
  const reduceMotion = useReduceMotion();
  return (
    <Stack.Navigator
      initialRouteName={initialRouteName}
      screenOptions={({ route }) => ({
        header: (props) => <AppHeader {...props} />,
        ...screenTransition(route, reduceMotion),
      })}
    >
      <Stack.Screen name="Dashboard" component={DashboardScreen} options={{ title: 'Dashboard' }} />
      <Stack.Screen
        name="DigitalCard"
        component={DigitalCardScreen}
        options={{ title: 'Business Card' }}
      />
      <Stack.Screen name="QRCode" component={QRCodeScreen} options={{ title: 'QR Code' }} />
      <Stack.Screen name="ShareCard" component={ShareCardScreen} options={{ title: 'Share Card' }} />
      <Stack.Screen name="Business" component={BusinessScreen} options={{ title: 'Business' }} />
      {/*
        `EditBusiness` and `EditBusinessCard` are two entry points into the
        same merged form (business info + digital card info, one Save) — see
        `EditBusinessScreen`'s doc comment. Both routes point at the same
        component rather than collapsing to one route name, so neither the
        Business screen's nor the Digital Card screen's existing
        `navigation.navigate` calls need to change.
      */}
      <Stack.Screen
        name="EditBusiness"
        component={Gated.EditBusinessScreen}
        options={{ title: 'Edit Business' }}
      />
      <Stack.Screen
        name="EditBusinessCard"
        component={Gated.EditBusinessScreen}
        options={{ title: 'Edit Business' }}
      />
      <Stack.Screen
        name="BusinessSettings"
        component={BusinessSettingsScreen}
        options={{ title: 'Business Settings' }}
      />
      <Stack.Screen
        name="PaymentMethods"
        component={Gated.PaymentMethodsScreen}
        options={{ title: 'Payment Methods' }}
      />
      <Stack.Screen
        name="PaymentMethodForm"
        component={Gated.PaymentMethodFormScreen}
        options={{ title: 'Payment Method' }}
      />
      <Stack.Screen
        name="InvoiceSettings"
        component={Gated.InvoiceSettingsScreen}
        options={{ title: 'Invoice Settings' }}
      />
      <Stack.Screen
        name="InvoiceTypeSelection"
        component={Gated.InvoiceTypeSelectionScreen}
        options={{ title: 'Invoice Type' }}
      />
      <Stack.Screen
        name="CustomInvoiceType"
        component={Gated.CustomInvoiceTypeScreen}
        options={{ title: 'Custom Invoice Type' }}
      />
      <Stack.Screen
        name="ItemList"
        component={ItemListScreen}
        options={({ route }) => ({
          // In picker mode (`onSelectItem`) this screen is reused by the
          // invoice-creation flow's "add from catalog" action rather than
          // the plain Items tab (see `ItemListScreen`'s doc comment).
          title: route.params?.onSelectItem ? 'Select Item' : 'Items',
        })}
      />
      <Stack.Screen
        name="CreateItem"
        component={Gated.CreateItemScreen}
        options={{ title: 'New Item' }}
      />
      <Stack.Screen name="EditItem" component={Gated.EditItemScreen} options={{ title: 'Edit Item' }} />
      <Stack.Screen
        name="CustomerList"
        component={CustomerListScreen}
        options={({ route }) => ({
          // In picker mode (`onSelectCustomer`) this screen is Step 1 of the
          // invoice-creation flow — the Stitch "Select Customer" design —
          // rather than the plain Customers tab.
          title: route.params?.onSelectCustomer ? 'Select Customer' : 'Customers',
        })}
      />
      <Stack.Screen
        name="CreateCustomer"
        component={Gated.CreateCustomerScreen}
        options={{ title: 'New Customer' }}
      />
      <Stack.Screen
        name="EditCustomer"
        component={Gated.EditCustomerScreen}
        options={{ title: 'Edit Customer' }}
      />
      <Stack.Screen
        name="CustomerDetail"
        component={CustomerDetailScreen}
        options={{ title: 'Customer Detail' }}
      />
      <Stack.Screen
        name="CustomerHistory"
        component={CustomerHistoryScreen}
        options={{ title: 'Customer History' }}
      />
      <Stack.Screen name="InvoiceList" component={InvoiceListScreen} options={{ title: 'Invoices' }} />
      <Stack.Screen
        name="CreateInvoiceItems"
        component={Gated.CreateInvoiceItemsScreen}
        options={{ title: 'Invoice Items' }}
      />
      <Stack.Screen
        name="EditInvoiceLine"
        component={Gated.EditInvoiceLineScreen}
        options={{ title: 'Line Item' }}
      />
      <Stack.Screen name="InvoiceReview" component={Gated.InvoiceReviewScreen} options={{ title: 'Review Invoice' }} />
      <Stack.Screen name="InvoiceDetail" component={InvoiceDetailScreen} options={{ title: 'Invoice' }} />
      <Stack.Screen name="EditInvoice" component={Gated.EditInvoiceScreen} options={{ title: 'Edit Invoice' }} />
      <Stack.Screen
        name="RecordPayment"
        component={Gated.RecordPaymentScreen}
        options={{ title: 'Record Payment' }}
      />
      <Stack.Screen name="EditPayment" component={Gated.EditPaymentScreen} options={{ title: 'Edit Payment' }} />
      <Stack.Screen
        name="PaymentHistory"
        component={PaymentHistoryScreen}
        options={{ title: 'Payments' }}
      />
      <Stack.Screen
        name="InvoicePdfPreview"
        component={InvoicePdfPreviewScreen}
        options={{ title: 'Invoice PDF' }}
      />
      <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
      <Stack.Screen
        name="InvoiceTemplates"
        component={InvoiceTemplatesScreen}
        options={{ title: 'Invoice Templates' }}
      />
      <Stack.Screen name="Security" component={SecurityScreen} options={{ title: 'Security' }} />
      <Stack.Screen name="Account" component={AccountScreen} options={{ title: 'Account' }} />
      <Stack.Screen name="Backup" component={BackupScreen} options={{ title: 'Backup & Restore' }} />
      <Stack.Screen name="CloudBackup" component={CloudBackupScreen} options={{ title: 'Cloud Backup' }} />
      <Stack.Screen
        name="CloudBackupHistory"
        component={CloudBackupHistoryScreen}
        options={{ title: 'Cloud Backup History' }}
      />
      <Stack.Screen
        name="UpgradeStorage"
        component={UpgradeStorageScreen}
        options={{ title: 'Upgrade Storage' }}
      />
      <Stack.Screen name="Pricing" component={PricingScreen} options={{ title: 'Plans & Subscription' }} />
      <Stack.Screen name="ReferEarn" component={ReferEarnScreen} options={{ title: 'Refer & Earn' }} />
      <Stack.Screen name="HowToUse" component={HowToUseScreen} options={{ title: 'How to Use Metriqo' }} />
      <Stack.Screen name="ExampleInvoices" component={ExampleInvoicesScreen} options={{ title: 'Example Invoices' }} />
      <Stack.Screen name="ExampleInvoice" component={ExampleInvoiceScreen} options={{ title: 'Example Invoice' }} />
      <Stack.Screen name="HelpFeedback" component={HelpFeedbackScreen} options={{ title: 'Help & Feedback' }} />
    </Stack.Navigator>
  );
}
