using GandumMasOee.WebAPI.Oee;

namespace GandumMasOee.Tests;
public class CalculationTests
{
    [Fact] public void CalculatesComponentsFromCountsAndTime() {
        var result=OeeCalculator.Calculate(480m,60m,7200m,200,190);
        Assert.Equal(0.875m,result.Availability);
        Assert.Equal(120m/420m,result.Performance);
        Assert.Equal(0.95m,result.Quality);
        Assert.Equal(result.Availability*result.Performance*result.Quality,result.Oee);
    }
    [Fact] public void MissingDataIsNotReportedAsZero() {
        var result=OeeCalculator.Calculate(0,0,0,0,0);
        Assert.Null(result.Availability); Assert.Null(result.Performance); Assert.Null(result.Quality); Assert.Null(result.Oee);
    }
    [Fact] public void DoesNotClampUnexpectedPerformance() {
        var result=OeeCalculator.Calculate(60,0,7200,100,100);
        Assert.Equal(2m,result.Performance); Assert.Equal(2m,result.Oee);
    }
    [Fact] public void ExcessiveDowntimeHasNoAvailability() {
        var result=OeeCalculator.Calculate(60,61,60,1,1);
        Assert.Null(result.Availability); Assert.Null(result.Performance); Assert.Null(result.Oee);
    }
}
