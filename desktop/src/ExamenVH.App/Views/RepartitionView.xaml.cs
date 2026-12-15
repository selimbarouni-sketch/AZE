using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using ExamenVH.App.ViewModels;

namespace ExamenVH.App.Views;

public partial class RepartitionView : UserControl
{
    private Point _depart;
    private EleveVue? _glisse;

    public RepartitionView() => InitializeComponent();

    private RepartitionViewModel? Vm => DataContext as RepartitionViewModel;

    private void Choisir(object sender, SelectionChangedEventArgs e)
    {
        if (Vm is { } vm && e.AddedItems.Count > 0 && e.AddedItems[0] is EleveVue el) vm.EleveChoisi = el;
    }

    private static EleveVue? EleveSous(object source) =>
        (source as DependencyObject) is { } d ? TrouverItem(d)?.DataContext as EleveVue : null;

    private static ListBoxItem? TrouverItem(DependencyObject? d)
    {
        while (d is not null and not ListBoxItem) d = d is Visual or System.Windows.Media.Media3D.Visual3D ? VisualTreeHelper.GetParent(d) : LogicalTreeHelper.GetParent(d);
        return d as ListBoxItem;
    }

    private void DebutGlisser(object sender, MouseButtonEventArgs e)
    {
        _depart = e.GetPosition(this);
        _glisse = EleveSous(e.OriginalSource);
    }

    private void Glisser(object sender, MouseEventArgs e)
    {
        if (_glisse is null || e.LeftButton != MouseButtonState.Pressed || Vm is not { Modifiable: true }) return;
        var p = e.GetPosition(this);
        if (Math.Abs(p.X - _depart.X) < SystemParameters.MinimumHorizontalDragDistance && Math.Abs(p.Y - _depart.Y) < SystemParameters.MinimumVerticalDragDistance) return;
        var el = _glisse;
        _glisse = null;
        DragDrop.DoDragDrop((DependencyObject)sender, new DataObject("eleve", el.Id), DragDropEffects.Move);
    }

    private void Deposer(object sender, DragEventArgs e)
    {
        if (e.Data.GetData("eleve") is string id && sender is FrameworkElement { Tag: string salle } && Vm is { } vm)
            Dispatcher.BeginInvoke(() => vm.Deplacer(id, salle));
    }
}
